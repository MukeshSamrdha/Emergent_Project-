import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { seedDatabase } from '../src/scripts/seed.js';
import { startTestDatabase, clearTestDatabase, stopTestDatabase } from './helpers/testDb.js';

const app = createApp();

describe('Multi-Tenant Demo Seed Script Verification', () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('seeds super-admin + 2 isolated businesses with 32 products each and historical KPIs', async () => {
    const summary = await seedDatabase();
    expect(summary.skipped).toBe(false);
    expect(summary.tenants[0].products).toBe(32);
    expect(summary.tenants[1].products).toBe(32);

    // Login as Apex owner -> check dashboard & products
    const apexLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'owner@apex.stockpilot.local', password: summary.demoPassword });
    expect(apexLogin.status).toBe(200);

    const apexDash = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('Authorization', `Bearer ${apexLogin.body.data.accessToken}`);
    expect(apexDash.status).toBe(200);
    expect(apexDash.body.data.kpis.totalOrders).toBe(2);
    expect(apexDash.body.data.kpis.overdueInvoicesCount).toBe(1);
    expect(apexDash.body.data.kpis.totalRevenue).toBeGreaterThan(0);

    // Login as Super Admin -> sees both organizations
    const saLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'superadmin@stockpilot.local', password: summary.demoPassword });
    expect(saLogin.status).toBe(200);

    const orgsRes = await request(app)
      .get('/api/v1/super-admin/organizations')
      .set('Authorization', `Bearer ${saLogin.body.data.accessToken}`);
    expect(orgsRes.status).toBe(200);
    expect(orgsRes.body.data).toHaveLength(2);
  });
});
