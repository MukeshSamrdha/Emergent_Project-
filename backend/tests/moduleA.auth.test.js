import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { startTestDatabase, clearTestDatabase, stopTestDatabase } from './helpers/testDb.js';

const app = createApp();
const STRONG_PW = 'StockPilot@2026!';

describe('Module A: Auth, RBAC, Sessions & Multi-Tenant Organization Isolation', () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  async function registerOrg(name, email) {
    const res = await request(app).post('/api/v1/auth/register-business').send({
      organizationName: name,
      firstName: 'Owner',
      lastName: 'Admin',
      email,
      password: STRONG_PW,
    });
    expect(res.status).toBe(201);
    return res;
  }

  it('registers a business with Argon2id password hashing and verifies email', async () => {
    const reg = await registerOrg('Apex Electricals', 'owner@apex.test');
    const dbUser = await User.findOne({ email: 'owner@apex.test' }).select('+passwordHash').lean();
    expect(dbUser.passwordHash).toMatch(/^\$argon2id\$/);
    expect(dbUser.emailVerified).toBe(false);

    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: reg.body.data.verificationTokenDevPreview });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verified).toBe(true);
  });

  it('rotates refresh tokens and revokes entire family on reuse detection', async () => {
    const reg = await registerOrg('Apex Electricals', 'owner@apex.test');
    const cookie1 = reg.headers['set-cookie'][0];

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie1);
    expect(refreshRes.status).toBe(200);
    const cookie2 = refreshRes.headers['set-cookie'][0];
    expect(cookie2).not.toBe(cookie1);

    // Replay old cookie1 -> reuse detected
    const replayRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie1);
    expect(replayRes.status).toBe(401);
    expect(replayRes.body.error.code).toBe('REFRESH_TOKEN_REUSE_DETECTED');

    // Subsequent attempt with cookie2 must also be revoked
    const afterRevoke = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie2);
    expect(afterRevoke.status).toBe(401);
  });

  it('locks account after 5 consecutive invalid login attempts', async () => {
    await registerOrg('Apex Electricals', 'owner@apex.test');

    for (let i = 0; i < 5; i += 1) {
      const bad = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'owner@apex.test', password: 'WrongPassword@1' });
      expect(bad.status).toBe(401);
    }

    const locked = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'owner@apex.test', password: STRONG_PW });
    expect(locked.status).toBe(423);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('supports password reset and invalidates existing sessions', async () => {
    const reg = await registerOrg('Apex Electricals', 'owner@apex.test');
    const oldToken = reg.body.data.accessToken;

    const forgot = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'owner@apex.test' });
    expect(forgot.status).toBe(200);

    const reset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: forgot.body.data.resetTokenDevPreview, newPassword: 'NewStrong@2026!' });
    expect(reset.status).toBe(200);

    const meWithOldToken = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${oldToken}`);
    expect(meWithOldToken.status).toBe(401);
  });

  it('enforces RBAC, invites, deactivation, and strict tenant isolation across two orgs', async () => {
    const apexReg = await registerOrg('Apex Electricals', 'owner@apex.test');
    const metroReg = await registerOrg('Metro Hardware', 'owner@metro.test');

    const apexToken = apexReg.body.data.accessToken;
    const metroToken = metroReg.body.data.accessToken;

    // Invite a WAREHOUSE_EMPLOYEE into Apex
    const inviteRes = await request(app)
      .post('/api/v1/users/invite')
      .set('Authorization', `Bearer ${apexToken}`)
      .send({
        firstName: 'Ravi',
        lastName: 'Kumar',
        email: 'ravi@apex.test',
        role: 'WAREHOUSE_EMPLOYEE',
      });
    expect(inviteRes.status).toBe(201);
    const invitedUserId = inviteRes.body.data.user.id;

    // Accept invite
    const acceptRes = await request(app)
      .post('/api/v1/users/accept-invite')
      .send({ token: inviteRes.body.data.inviteTokenDevPreview, password: STRONG_PW });
    expect(acceptRes.status).toBe(200);

    // Metro owner CANNOT change role of Apex user (tenant isolation returns 404)
    const crossTenantMutate = await request(app)
      .patch(`/api/v1/users/${invitedUserId}/role`)
      .set('Authorization', `Bearer ${metroToken}`)
      .send({ role: 'FINANCE_MANAGER' });
    expect(crossTenantMutate.status).toBe(404);

    // Warehouse employee login -> forbidden from inviting users (RBAC 403)
    const raviLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ravi@apex.test', password: STRONG_PW });
    expect(raviLogin.status).toBe(200);

    const rbacDenied = await request(app)
      .post('/api/v1/users/invite')
      .set('Authorization', `Bearer ${raviLogin.body.data.accessToken}`)
      .send({
        firstName: 'X',
        lastName: 'Y',
        email: 'x@apex.test',
        role: 'SALES_EMPLOYEE',
      });
    expect(rbacDenied.status).toBe(403);

    // Deactivating Ravi immediately blocks his active JWT
    const deactivate = await request(app)
      .patch(`/api/v1/users/${invitedUserId}/status`)
      .set('Authorization', `Bearer ${apexToken}`)
      .send({ status: 'DEACTIVATED' });
    expect(deactivate.status).toBe(200);

    const raviMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${raviLogin.body.data.accessToken}`);
    expect(raviMe.status).toBe(401);
    expect(raviMe.body.error.code).toBe('SESSION_REVOKED');
  });
});
