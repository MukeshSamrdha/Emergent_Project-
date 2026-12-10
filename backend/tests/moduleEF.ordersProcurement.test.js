import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startTestDatabase, clearTestDatabase, stopTestDatabase } from './helpers/testDb.js';

const app = createApp();
const STRONG_PW = 'StockPilot@2026!';

describe('Modules E & F: Order Lifecycle, Idempotency, Procurement & Goods Receipt', () => {
  let token;
  let customerId;
  let supplierId;
  let productId;

  beforeAll(async () => {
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
        name: 'Kiran Retail',
        companyName: 'Kiran Electronics',
        creditLimit: 50000,
      });
    customerId = cust.body.data._id;

    const sup = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Lumen Rep',
        companyName: 'Lumen Wholesale',
        reliabilityScore: 90,
      });
    supplierId = sup.body.data._id;

    const prod = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: '9W LED Bulb',
        sku: 'LED-9W',
        purchasePrice: 50,
        sellingPrice: 100,
        taxRate: 18,
        reorderThreshold: 15,
        safetyStock: 5,
        initialStock: 10,
      });
    productId = prod.body.data._id;

    await request(app)
      .post(`/api/v1/suppliers/${supplierId}/products`)
      .set('Authorization', `Bearer ${token}`)
      .send({ productId, unitCost: 48, moq: 10, leadTimeDays: 3 });
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('enforces Idempotency-Key on order creation and rejects invalid order state transitions', async () => {
    const payload = {
      customerId,
      submitImmediately: true,
      items: [{ productId, quantity: 5 }],
    };

    const res1 = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'idem-order-001')
      .send(payload);
    expect(res1.status).toBe(201);
    expect(res1.body.data.totalAmount).toBe(590); // 5*100 + 18% tax

    const res2 = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'idem-order-001')
      .send(payload);
    expect(res2.status).toBe(200);
    expect(res2.body.data._id).toBe(res1.body.data._id);
    expect(res2.body.meta.idempotentReplay).toBe(true);

    // Jumping directly from SUBMITTED -> DELIVERED must fail with 422
    const invalidTransition = await request(app)
      .patch(`/api/v1/orders/${res1.body.data._id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ targetStatus: 'DELIVERED' });
    expect(invalidTransition.status).toBe(422);
    expect(invalidTransition.body.error.code).toBe('INVALID_STATE_TRANSITION');
  });

  it('detects insufficient stock, procures via PO + goods receipt, reserves stock, and handles cancellation release', async () => {
    // Customer requests 50 bulbs (only 10 available)
    const ord = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        customerId,
        submitImmediately: true,
        items: [{ productId, quantity: 50 }],
      });
    const orderId = ord.body.data._id;

    // Validate fails with 409 INSUFFICIENT_STOCK
    const valFail = await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ targetStatus: 'VALIDATED' });
    expect(valFail.status).toBe(409);

    // Replenishment recommendation detects low stock (10 <= 15+5) and recommends supplier
    const recRes = await request(app)
      .get('/api/v1/procurement/recommendations')
      .set('Authorization', `Bearer ${token}`);
    expect(recRes.status).toBe(200);
    expect(recRes.body.data).toHaveLength(1);
    expect(recRes.body.data[0].topSupplier.companyName).toBe('Lumen Wholesale');

    // Create PO for 60 bulbs -> Submit -> Approve -> Partial Receipt (20) -> Final Receipt (40)
    const poRes = await request(app)
      .post('/api/v1/procurement/purchase-orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ supplierId, items: [{ productId, quantity: 60 }] });
    expect(poRes.status).toBe(201);
    const poId = poRes.body.data._id;

    await request(app)
      .post(`/api/v1/procurement/purchase-orders/${poId}/submit`)
      .set('Authorization', `Bearer ${token}`);
    await request(app)
      .post(`/api/v1/procurement/purchase-orders/${poId}/approve`)
      .set('Authorization', `Bearer ${token}`);

    const partial = await request(app)
      .post(`/api/v1/procurement/purchase-orders/${poId}/receive`)
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [{ productId, quantity: 20 }] });
    expect(partial.status).toBe(200);
    expect(partial.body.data.status).toBe('PARTIALLY_RECEIVED');

    const finalReceipt = await request(app)
      .post(`/api/v1/procurement/purchase-orders/${poId}/receive`)
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [{ productId, quantity: 40 }] });
    expect(finalReceipt.status).toBe(200);
    expect(finalReceipt.body.data.status).toBe('RECEIVED');

    // Now onHand is 70 -> Order can validate & approve (reserves 50 -> available 20)
    const valOk = await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ targetStatus: 'VALIDATED' });
    expect(valOk.status).toBe(200);

    const approveOk = await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ targetStatus: 'APPROVED' });
    expect(approveOk.status).toBe(200);

    const prodAfterReserve = await request(app)
      .get(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(prodAfterReserve.body.data.stock).toEqual({
      onHandQty: 70,
      reservedQty: 50,
      availableQty: 20,
    });

    // Cancel order -> reservedQty released back to 0
    const cancelOk = await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ targetStatus: 'CANCELLED', reason: 'Customer postponed' });
    expect(cancelOk.status).toBe(200);

    const prodAfterCancel = await request(app)
      .get(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(prodAfterCancel.body.data.stock).toEqual({
      onHandQty: 70,
      reservedQty: 0,
      availableQty: 70,
    });
  });
});
