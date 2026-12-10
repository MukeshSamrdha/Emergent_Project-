import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { computeInternalSignature } from '../src/middleware/internalAuth.js';
import { startTestDatabase, clearTestDatabase, stopTestDatabase } from './helpers/testDb.js';

const app = createApp();
const STRONG_PW = 'StockPilot@2026!';

function signInternal(method, path, bodyObj, orgId, userId, role) {
  const rawBody = JSON.stringify(bodyObj);
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = computeInternalSignature({
    timestamp: ts,
    method,
    path,
    rawBody,
    orgId,
    userId,
    role,
  });
  return {
    rawBody,
    headers: {
      'Content-Type': 'application/json',
      'x-internal-token': env.internalServiceToken,
      'x-internal-timestamp': ts,
      'x-internal-signature': sig,
      'x-tenant-org-id': String(orgId),
      'x-tenant-user-id': String(userId),
      'x-tenant-role': role,
    },
  };
}

describe('Stage 6: Security Hardening, Expiry, Injection & Cross-Tenant Matrix', () => {
  let apexAuth;
  let metroAuth;
  let apexOrderId;
  let apexInvoiceId;
  let apexPoId;

  beforeAll(async () => {
    process.env.RAZORPAY_WEBHOOK_SECRET = 'rzp_wh_stage6_secret';
    await startTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
    const a = await request(app).post('/api/v1/auth/register-business').send({
      organizationName: 'Apex Electricals',
      firstName: 'A',
      lastName: 'Owner',
      email: 'owner@apex.test',
      password: STRONG_PW,
    });
    const m = await request(app).post('/api/v1/auth/register-business').send({
      organizationName: 'Metro Hardware',
      firstName: 'M',
      lastName: 'Owner',
      email: 'owner@metro.test',
      password: STRONG_PW,
    });
    apexAuth = a.body.data;
    metroAuth = m.body.data;

    const cust = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({ name: 'Buyer', companyName: 'Buyer Co', creditLimit: 100000 });

    const sup = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({ name: 'Sup', companyName: 'Sup Co' });

    const prod = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({
        name: 'LED 9W',
        sku: 'LED-9W',
        purchasePrice: 40,
        sellingPrice: 80,
        initialStock: 50,
      });

    const ord = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({
        customerId: cust.body.data._id,
        submitImmediately: true,
        items: [{ productId: prod.body.data._id, quantity: 5 }],
      });
    apexOrderId = ord.body.data._id;

    await request(app)
      .patch(`/api/v1/orders/${apexOrderId}/status`)
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({ targetStatus: 'VALIDATED' });
    await request(app)
      .patch(`/api/v1/orders/${apexOrderId}/status`)
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({ targetStatus: 'APPROVED' });

    const inv = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({ orderId: apexOrderId });
    apexInvoiceId = inv.body.data._id;

    const po = await request(app)
      .post('/api/v1/procurement/purchase-orders')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({
        supplierId: sup.body.data._id,
        items: [{ productId: prod.body.data._id, quantity: 20 }],
      });
    apexPoId = po.body.data._id;
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('rejects expired JWT access tokens with 401 TOKEN_EXPIRED', async () => {
    const expiredJwt = jwt.sign(
      { sub: apexAuth.user.id, orgId: apexAuth.organization.id, role: 'BUSINESS_OWNER', sid: '000000000000000000000001' },
      env.jwtAccessSecret,
      { expiresIn: '-10s' },
    );

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredJwt}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('blocks NoSQL operator injection in JSON request bodies', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: { $ne: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_INPUT_KEY');
  });

  it('blocks cross-tenant access across orders, invoices, and purchase orders', async () => {
    const [ordCross, invCross, poCross] = await Promise.all([
      request(app)
        .get(`/api/v1/orders/${apexOrderId}`)
        .set('Authorization', `Bearer ${metroAuth.accessToken}`),
      request(app)
        .get(`/api/v1/invoices/${apexInvoiceId}`)
        .set('Authorization', `Bearer ${metroAuth.accessToken}`),
      request(app)
        .get(`/api/v1/procurement/purchase-orders/${apexPoId}`)
        .set('Authorization', `Bearer ${metroAuth.accessToken}`),
    ]);

    expect(ordCross.status).toBe(404);
    expect(invCross.status).toBe(404);
    expect(poCross.status).toBe(404);
  });

  it('rejects invalid internal AI tool arguments with 400 VALIDATION_ERROR', async () => {
    const badTool = signInternal(
      'POST',
      '/api/internal/tools/suppliers/compare',
      { productId: 'not-an-object-id', quantity: -5 },
      apexAuth.organization.id,
      apexAuth.user.id,
      'BUSINESS_OWNER',
    );
    const res = await request(app)
      .post('/api/internal/tools/suppliers/compare')
      .set(badTool.headers)
      .send(badTool.rawBody);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects spoofed Razorpay webhook signatures with 401', async () => {
    const payload = JSON.stringify({ event: 'payment.captured', payload: {} });
    const res = await request(app)
      .post('/api/v1/payments/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'tampered_signature_0000')
      .send(payload);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_WEBHOOK_SIGNATURE');
  });
});
