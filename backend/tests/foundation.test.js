import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { computeInternalSignature } from '../src/middleware/internalAuth.js';

const app = createApp();

describe('Stage 2 Backend Foundation', () => {
  it('GET /api/v1/health returns 200 with service metadata and X-Request-Id', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.service).toBe('stockpilot-backend');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('propagates valid incoming X-Request-Id header', async () => {
    const res = await request(app)
      .get('/api/v1/health')
      .set('X-Request-Id', 'req_custom_12345');
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe('req_custom_12345');
    expect(res.body.requestId).toBe('req_custom_12345');
  });

  it('GET /api/v1/ready reports degraded 503 cleanly when MongoDB/Redis are disconnected', async () => {
    const res = await request(app).get('/api/v1/ready');
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.data.status).toBe('degraded');
    expect(res.body.data.dependencies.mongodb.status).toBe('down');
    expect(res.body.data.dependencies.redis.status).toBe('down');
  });

  it('returns standard 404 JSON error envelope on unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.requestId).toBeTruthy();
  });

  it('rejects NoSQL operator injection keys ($ / .) in query and body', async () => {
    const res = await request(app).get('/api/v1/health?filter[$ne]=1');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_INPUT_KEY');
  });

  it('rejects unauthenticated requests to /api/internal/health', async () => {
    const res = await request(app).get('/api/internal/health');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INTERNAL_AUTH_REQUIRED');
  });

  it('rejects expired timestamps on /api/internal/health', async () => {
    const staleTs = String(Math.floor(Date.now() / 1000) - 300);
    const sig = computeInternalSignature({
      timestamp: staleTs,
      method: 'GET',
      path: '/api/internal/health',
    });

    const res = await request(app)
      .get('/api/internal/health')
      .set('x-internal-token', env.internalServiceToken)
      .set('x-internal-timestamp', staleTs)
      .set('x-internal-signature', sig);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INTERNAL_TIMESTAMP_EXPIRED');
  });

  it('accepts properly HMAC-signed internal requests with tenant context', async () => {
    const ts = String(Math.floor(Date.now() / 1000));
    const orgId = 'org_123';
    const userId = 'usr_456';
    const role = 'BUSINESS_OWNER';
    const sig = computeInternalSignature({
      timestamp: ts,
      method: 'GET',
      path: '/api/internal/health',
      rawBody: '',
      orgId,
      userId,
      role,
    });

    const res = await request(app)
      .get('/api/internal/health')
      .set('x-internal-token', env.internalServiceToken)
      .set('x-internal-timestamp', ts)
      .set('x-internal-signature', sig)
      .set('x-tenant-org-id', orgId)
      .set('x-tenant-user-id', userId)
      .set('x-tenant-role', role);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.authenticated).toBe(true);
    expect(res.body.data.context).toEqual({
      organizationId: orgId,
      userId,
      role,
    });
  });
});
