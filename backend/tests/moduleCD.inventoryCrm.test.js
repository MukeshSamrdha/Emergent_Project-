import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import * as inventoryService from '../src/services/inventoryService.js';
import { startTestDatabase, clearTestDatabase, stopTestDatabase } from './helpers/testDb.js';

const app = createApp();
const STRONG_PW = 'StockPilot@2026!';

describe('Modules C & D: Products, Atomic Inventory Ledger, Customers & Supplier Comparison', () => {
  let apexAuth;
  let metroAuth;

  beforeAll(async () => {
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
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('enforces org-scoped SKU uniqueness and cross-tenant product isolation', async () => {
    const p1 = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({
        name: '9W LED Bulb',
        sku: 'LED-009',
        purchasePrice: 45,
        sellingPrice: 80,
        initialStock: 25,
      });
    expect(p1.status).toBe(201);

    // Duplicate SKU within Apex fails with 409
    const dupApex = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({
        name: '9W LED Bulb Clone',
        sku: 'LED-009',
        purchasePrice: 45,
        sellingPrice: 80,
      });
    expect(dupApex.status).toBe(409);
    expect(dupApex.body.error.code).toBe('DUPLICATE_SKU');

    // Same SKU in Metro succeeds cleanly
    const metroSameSku = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${metroAuth.accessToken}`)
      .send({
        name: 'Metro LED Bulb',
        sku: 'LED-009',
        purchasePrice: 40,
        sellingPrice: 75,
      });
    expect(metroSameSku.status).toBe(201);

    // Metro cannot read Apex product ID
    const crossRead = await request(app)
      .get(`/api/v1/products/${p1.body.data._id}`)
      .set('Authorization', `Bearer ${metroAuth.accessToken}`);
    expect(crossRead.status).toBe(404);
  });

  it('prevents negative stock and race-condition over-reservation via atomic ledger updates', async () => {
    const prod = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({
        name: 'Ceiling Fan 1200mm',
        sku: 'FAN-1200',
        purchasePrice: 900,
        sellingPrice: 1450,
        reorderThreshold: 10,
        safetyStock: 5,
        initialStock: 20,
      });
    const productId = prod.body.data._id;

    // Attempt outbound adjustment exceeding available stock -> 409
    const badAdj = await request(app)
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({
        productId,
        type: 'ADJUSTMENT_OUT',
        quantity: 25,
        reason: 'Invalid write-off',
      });
    expect(badAdj.status).toBe(409);
    expect(badAdj.body.error.code).toBe('INSUFFICIENT_STOCK');

    // Concurrent reservations: 3 concurrent attempts of 10 each against 20 stock -> max 2 succeed
    const results = await Promise.allSettled([
      inventoryService.applyMovement({
        organizationId: apexAuth.organization.id,
        productId,
        type: 'RESERVATION',
        quantity: 10,
        referenceType: 'ORDER',
        referenceId: 'ord-1',
        performedBy: apexAuth.user.id,
      }),
      inventoryService.applyMovement({
        organizationId: apexAuth.organization.id,
        productId,
        type: 'RESERVATION',
        quantity: 10,
        referenceType: 'ORDER',
        referenceId: 'ord-2',
        performedBy: apexAuth.user.id,
      }),
      inventoryService.applyMovement({
        organizationId: apexAuth.organization.id,
        productId,
        type: 'RESERVATION',
        quantity: 10,
        referenceType: 'ORDER',
        referenceId: 'ord-3',
        performedBy: apexAuth.user.id,
      }),
    ]);

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(succeeded).toHaveLength(2);
    expect(rejected).toHaveLength(1);

    const ledgerRes = await request(app)
      .get(`/api/v1/inventory/${productId}/ledger`)
      .set('Authorization', `Bearer ${apexAuth.accessToken}`);
    expect(ledgerRes.status).toBe(200);
    // 1 opening ADJUSTMENT_IN + 2 successful RESERVATION entries
    expect(ledgerRes.body.data).toHaveLength(3);

    // Low-stock notification should also have fired when available dropped to 0
    const notifRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.some((n) => n.type === 'LOW_STOCK')).toBe(true);
  });

  it('compares suppliers deterministically by price, reliability, lead time, and MOQ', async () => {
    const prod = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({
        name: 'Modular Switch 6A',
        sku: 'SW-6A',
        purchasePrice: 20,
        sellingPrice: 35,
      });
    const productId = prod.body.data._id;

    const s1 = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({ name: 'Raj', companyName: 'Lumen Wholesale', reliabilityScore: 95 });
    const s2 = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({ name: 'Vikram', companyName: 'Budget Traders', reliabilityScore: 60 });

    await request(app)
      .post(`/api/v1/suppliers/${s1.body.data._id}/products`)
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({ productId, unitCost: 19, moq: 10, leadTimeDays: 2, isPreferred: true });

    await request(app)
      .post(`/api/v1/suppliers/${s2.body.data._id}/products`)
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({ productId, unitCost: 18, moq: 100, leadTimeDays: 9 });

    // Request 20 units -> Budget Traders fails MOQ=100, Lumen Wholesale ranks #1
    const cmp = await request(app)
      .get(`/api/v1/suppliers/compare?productId=${productId}&quantity=20`)
      .set('Authorization', `Bearer ${apexAuth.accessToken}`);
    expect(cmp.status).toBe(200);
    expect(cmp.body.data.suppliers).toHaveLength(2);
    expect(cmp.body.data.suppliers[0].companyName).toBe('Lumen Wholesale');
    expect(cmp.body.data.suppliers[0].meetsMoq).toBe(true);
    expect(cmp.body.data.suppliers[1].meetsMoq).toBe(false);
  });
});
