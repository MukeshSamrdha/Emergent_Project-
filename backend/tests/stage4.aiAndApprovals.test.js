import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { computeInternalSignature } from '../src/middleware/internalAuth.js';
import { AgentExecution } from '../src/models/AgentExecution.js';
import { AgentToolCall } from '../src/models/AgentToolCall.js';
import { AuditLog } from '../src/models/AuditLog.js';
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

describe('Stage 4: Controlled AI Tools, RBAC, Approvals, Observability & Graceful Fallback', () => {
  let apexAuth;
  let metroAuth;
  let productId;
  let supplierId;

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

    const sup = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({ name: 'Prime', companyName: 'Prime Luminaires', reliabilityScore: 94 });
    supplierId = sup.body.data._id;

    const prod = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({
        name: '9W LED Bulb',
        sku: 'LED-9W',
        purchasePrice: 45,
        sellingPrice: 85,
        reorderThreshold: 25,
        safetyStock: 10,
        initialStock: 10,
      });
    productId = prod.body.data._id;
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('enforces RBAC & tenant isolation on internal AI tools and logs AgentToolCalls', async () => {
    const exec = await AgentExecution.create({
      organizationId: apexAuth.organization.id,
      userId: apexAuth.user.id,
      taskDescription: 'Check overdue invoices',
      status: 'RUNNING',
    });

    // WAREHOUSE_EMPLOYEE lacks FINANCE_READ -> 403 TOOL_PERMISSION_DENIED + logged as DENIED
    const deniedReq = signInternal(
      'POST',
      '/api/internal/tools/finance/overdue-invoices',
      { executionId: String(exec._id), agentName: 'FINANCE_AGENT' },
      apexAuth.organization.id,
      apexAuth.user.id,
      'WAREHOUSE_EMPLOYEE',
    );
    const deniedRes = await request(app)
      .post('/api/internal/tools/finance/overdue-invoices')
      .set(deniedReq.headers)
      .send(deniedReq.rawBody);
    expect(deniedRes.status).toBe(403);
    expect(deniedRes.body.error.code).toBe('TOOL_PERMISSION_DENIED');

    const deniedLogs = await AgentToolCall.find({ executionId: exec._id, status: 'DENIED' }).lean();
    expect(deniedLogs).toHaveLength(1);

    // Cross-tenant query from Metro context returns empty for Apex SKU
    const crossReq = signInternal(
      'POST',
      '/api/internal/tools/products/search',
      { query: 'LED-9W', agentName: 'ORDER_INTELLIGENCE_AGENT' },
      metroAuth.organization.id,
      metroAuth.user.id,
      'BUSINESS_OWNER',
    );
    const crossRes = await request(app)
      .post('/api/internal/tools/products/search')
      .set(crossReq.headers)
      .send(crossReq.rawBody);
    expect(crossRes.status).toBe(200);
    expect(crossRes.body.data).toHaveLength(0);
  });

  it('routes AI PO proposal through Approval Centre -> Approve -> Goods Receipt -> AuditLog', async () => {
    const exec = await AgentExecution.create({
      organizationId: apexAuth.organization.id,
      userId: apexAuth.user.id,
      taskDescription: 'Prepare PO for low-stock LED bulbs',
      status: 'RUNNING',
    });

    const proposeReq = signInternal(
      'POST',
      '/api/internal/tools/procurement/propose-po',
      {
        executionId: String(exec._id),
        agentName: 'PROCUREMENT_AGENT',
        supplierId,
        reason: 'Stock below reorder threshold',
        items: [{ productId, quantity: 50, unitCost: 45 }],
      },
      apexAuth.organization.id,
      apexAuth.user.id,
      'BUSINESS_OWNER',
    );
    const propRes = await request(app)
      .post('/api/internal/tools/procurement/propose-po')
      .set(proposeReq.headers)
      .send(proposeReq.rawBody);
    expect(propRes.status).toBe(200);
    const approvalId = propRes.body.data.approval._id;
    const poId = propRes.body.data.purchaseOrder._id;

    // Execution should now be WAITING_FOR_APPROVAL
    const execMid = await request(app)
      .get(`/api/v1/ai/executions/${exec._id}`)
      .set('Authorization', `Bearer ${apexAuth.accessToken}`);
    expect(execMid.status).toBe(200);
    expect(execMid.body.data.status).toBe('WAITING_FOR_APPROVAL');
    expect(execMid.body.data.toolCalls).toHaveLength(1);

    // Owner approves in Approval Centre -> PO becomes APPROVED, Execution becomes COMPLETED
    const approveRes = await request(app)
      .post(`/api/v1/approvals/${approvalId}/approve`)
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({ reviewNotes: 'Approved for immediate restock' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.approval.status).toBe('EXECUTED');
    expect(approveRes.body.data.executionResult.status).toBe('APPROVED');

    const execDone = await request(app)
      .get(`/api/v1/ai/executions/${exec._id}`)
      .set('Authorization', `Bearer ${apexAuth.accessToken}`);
    expect(execDone.body.data.status).toBe('COMPLETED');

    const audit = await AuditLog.findOne({
      organizationId: apexAuth.organization.id,
      action: 'APPROVAL_EXECUTED_CREATE_PURCHASE_ORDER',
    }).lean();
    expect(audit).toBeTruthy();
    expect(audit.actorType).toBe('AGENT_APPROVED');

    // Goods receipt increases stock to 60
    const recvRes = await request(app)
      .post(`/api/v1/procurement/purchase-orders/${poId}/receive`)
      .set('Authorization', `Bearer ${apexAuth.accessToken}`)
      .send({ items: [{ productId, quantity: 50 }] });
    expect(recvRes.status).toBe(200);
    expect(recvRes.body.data.status).toBe('RECEIVED');
  });

  it('degrades gracefully with 503 when AI service is unreachable without affecting core ERP', async () => {
    const prevUrl = env.aiServiceUrl;
    env.aiServiceUrl = 'http://127.0.0.1:59999';

    try {
      const convRes = await request(app)
        .post('/api/v1/ai/conversations')
        .set('Authorization', `Bearer ${apexAuth.accessToken}`)
        .send({ title: 'Outage Test' });
      expect(convRes.status).toBe(201);

      const msgRes = await request(app)
        .post(`/api/v1/ai/conversations/${convRes.body.data._id}/messages`)
        .set('Authorization', `Bearer ${apexAuth.accessToken}`)
        .send({ message: 'Summarize business performance' });
      expect(msgRes.status).toBe(503);
      expect(msgRes.body.error.code).toBe('AI_SERVICE_UNAVAILABLE');

      // Core ERP products API remains unaffected
      const prodList = await request(app)
        .get('/api/v1/products')
        .set('Authorization', `Bearer ${apexAuth.accessToken}`);
      expect(prodList.status).toBe(200);
    } finally {
      env.aiServiceUrl = prevUrl;
    }
  });
});
