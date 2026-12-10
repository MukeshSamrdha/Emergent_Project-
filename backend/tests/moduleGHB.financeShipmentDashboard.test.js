import crypto from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startTestDatabase, clearTestDatabase, stopTestDatabase } from './helpers/testDb.js';

const app = createApp();
const STRONG_PW = 'StockPilot@2026!';

describe('Modules G, H, I & B: Invoicing, Razorpay Verification/Webhook, Shipments & Dashboard', () => {
  let token;
  let customerId;
  let productId;
  let orderId;

  beforeAll(async () => {
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret_12345';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'rzp_webhook_secret_67890';
    await startTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
    const reg = await request(app).post('/api/v1/auth/register-business').send({
      organizationName: 'Apex Electricals',
      firstName: 'Owner',
      lastName: 'One',
      email: 'owner@apex.test',
      password: STRONG_PW,
    });
    token = reg.body.data.accessToken;

    const cust = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Metro Mart',
        companyName: 'Metro Mart Retail',
        email: 'billing@metromart.test',
        creditLimit: 100000,
      });
    customerId = cust.body.data._id;

    const prod = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Switch 6A',
        sku: 'SW-06A',
        purchasePrice: 30,
        sellingPrice: 50,
        taxRate: 18,
        initialStock: 100,
      });
    productId = prod.body.data._id;

    const ord = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        customerId,
        submitImmediately: true,
        items: [{ productId, quantity: 20 }],
      });
    orderId = ord.body.data._id;

    await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ targetStatus: 'VALIDATED' });
    await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ targetStatus: 'APPROVED' });
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('fulfils an order via Shipment dispatch & delivery, deducting reserved stock cleanly', async () => {
    const shipRes = await request(app)
      .post('/api/v1/shipments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId,
        driverName: 'Suresh',
        vehicleNumber: 'KA-01-AB-1234',
        dispatchImmediately: true,
      });
    expect(shipRes.status).toBe(201);
    expect(shipRes.body.data.status).toBe('DISPATCHED');

    const prodAfterDispatch = await request(app)
      .get(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(prodAfterDispatch.body.data.stock).toEqual({
      onHandQty: 80,
      reservedQty: 0,
      availableQty: 80,
    });

    const deliverRes = await request(app)
      .patch(`/api/v1/shipments/${shipRes.body.data._id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'DELIVERED' });
    expect(deliverRes.status).toBe(200);

    const ordAfter = await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(ordAfter.body.data.status).toBe('DELIVERED');
  });

  it('generates invoice, verifies Razorpay HMAC payment & duplicate webhook idempotency, and aggregates Dashboard KPIs', async () => {
    const invRes = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${token}`)
      .send({ orderId });
    expect(invRes.status).toBe(201);
    const invoiceId = invRes.body.data._id;
    expect(invRes.body.data.totalAmount).toBe(1180); // 20*50 + 18% tax

    // Create Razorpay order server-side
    const rzpOrd = await request(app)
      .post('/api/v1/payments/razorpay/create-order')
      .set('Authorization', `Bearer ${token}`)
      .send({ invoiceId });
    expect(rzpOrd.status).toBe(201);
    const providerOrderId = rzpOrd.body.data.providerOrderId;

    // Tampered Razorpay signature must be rejected
    const badVerify = await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({
        invoiceId,
        razorpayOrderId: providerOrderId,
        razorpayPaymentId: 'pay_test_999',
        razorpaySignature: 'deadbeef',
      });
    expect(badVerify.status).toBe(400);
    expect(badVerify.body.error.code).toBe('INVALID_PAYMENT_SIGNATURE');

    // Valid Razorpay webhook -> captured + deduplicated on replay
    const webhookBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_test_webhook_001',
            order_id: providerOrderId,
            amount: 118000,
          },
        },
      },
    });
    const webhookSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(webhookBody)
      .digest('hex');

    const wh1 = await request(app)
      .post('/api/v1/payments/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', webhookSig)
      .send(webhookBody);
    expect(wh1.status).toBe(200);
    expect(wh1.body.data.invoice.status).toBe('PAID');
    expect(wh1.body.data.invoice.balanceDue).toBe(0);

    // Replay duplicate webhook -> deduplicated, customer balance never double-decremented
    const wh2 = await request(app)
      .post('/api/v1/payments/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', webhookSig)
      .send(webhookBody);
    expect(wh2.status).toBe(200);
    expect(wh2.body.data.deduplicated).toBe(true);

    const custAfter = await request(app)
      .get(`/api/v1/customers/${customerId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(custAfter.body.data.outstandingBalance).toBe(0);

    // Dashboard summary reflects real DB totals
    const dash = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('Authorization', `Bearer ${token}`);
    expect(dash.status).toBe(200);
    expect(dash.body.data.kpis.totalRevenue).toBe(1180);
    expect(dash.body.data.kpis.totalOrders).toBe(1);
    expect(dash.body.data.kpis.inventoryValuation).toBe(3000); // 100 * 30
    expect(dash.body.data.topSellingProducts[0].sku).toBe('SW-06A');
  });
});
