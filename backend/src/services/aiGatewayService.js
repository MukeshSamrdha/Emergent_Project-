import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { Conversation } from '../models/Conversation.js';
import { AgentExecution } from '../models/AgentExecution.js';
import { AgentToolCall } from '../models/AgentToolCall.js';
import { AppError } from '../utils/AppError.js';
import { assertObjectId, buildPaginationMeta, parsePagination } from '../utils/dbHelpers.js';
import { computeInternalSignature } from '../middleware/internalAuth.js';
import { toolHandlers } from './internalToolService.js';

async function callAiService(path, bodyObj, auth) {
  const rawBody = JSON.stringify(bodyObj);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const orgId = String(auth.organizationId);
  const userId = String(auth.userId);
  const role = String(auth.role);

  const signature = computeInternalSignature({
    timestamp,
    method: 'POST',
    path,
    rawBody,
    orgId,
    userId,
    role,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);

  try {
    const response = await fetch(`${env.aiServiceUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-token': env.internalServiceToken,
        'x-internal-timestamp': timestamp,
        'x-internal-signature': signature,
        'x-tenant-org-id': orgId,
        'x-tenant-user-id': userId,
        'x-tenant-role': role,
        'x-request-id': auth.requestId || `req_${crypto.randomUUID().replace(/-/g, '')}`,
      },
      body: rawBody,
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new AppError(data?.error?.message || `AI service returned HTTP ${response.status}`, {
        statusCode: response.status >= 500 ? 503 : response.status,
        code: data?.error?.code || 'AI_SERVICE_ERROR',
      });
    }
    return data;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      err.name === 'AbortError'
        ? 'AI agent workflow timed out'
        : 'AI service is currently unavailable; core ERP operations remain unaffected.',
      { statusCode: 503, code: 'AI_SERVICE_UNAVAILABLE' },
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function listConversations(organizationId, userId) {
  return Conversation.find({ organizationId, userId })
    .select('_id title lastMessageAt createdAt')
    .sort({ lastMessageAt: -1 })
    .limit(50)
    .lean();
}

export async function createConversation(organizationId, userId, title = 'Business Assistant') {
  const conv = await Conversation.create({
    organizationId,
    userId,
    title,
    messages: [],
  });
  return conv.toObject();
}

export async function getConversationById(organizationId, userId, conversationId) {
  const id = assertObjectId(conversationId, 'conversationId');
  const conv = await Conversation.findOne({ _id: id, organizationId, userId }).lean();
  if (!conv) throw new AppError('Conversation not found', { statusCode: 404, code: 'NOT_FOUND' });
  return conv;
}

export async function sendMessage(organizationId, conversationId, { message, mode = 'CHAT', customerId = null }, auth) {
  const convId = assertObjectId(conversationId, 'conversationId');
  const conv = await Conversation.findOne({ _id: convId, organizationId, userId: auth.userId });
  if (!conv) throw new AppError('Conversation not found', { statusCode: 404, code: 'NOT_FOUND' });

  const execution = await AgentExecution.create({
    organizationId,
    userId: auth.userId,
    conversationId: conv._id,
    requestId: auth.requestId || '',
    taskDescription: message.slice(0, 500),
    status: 'RUNNING',
    startedAt: new Date(),
  });

  conv.messages.push({ role: 'user', content: message, executionId: execution._id });
  conv.lastMessageAt = new Date();
  await conv.save();

  const recentHistory = conv.messages.slice(-11, -1).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  try {
    const aiResult = await callAiService(
      '/v1/agent/execute',
      {
        execution_id: String(execution._id),
        organization_id: String(organizationId),
        user_id: String(auth.userId),
        role: auth.role,
        message,
        mode,
        customer_id: customerId,
        history: recentHistory,
      },
      auth,
    );

    const refreshedExec = await AgentExecution.findById(execution._id).lean();
    const hasPendingApprovals =
      (refreshedExec?.approvalIds?.length || 0) > 0 ||
      (aiResult.approval_ids?.length || 0) > 0;

    const finalStatus = hasPendingApprovals ? 'WAITING_FOR_APPROVAL' : 'COMPLETED';
    await AgentExecution.updateOne(
      { _id: execution._id },
      {
        $set: {
          status: finalStatus,
          supervisorRoute: aiResult.route || [],
          agentName: aiResult.primary_agent || 'SUPERVISOR_AGENT',
          completedAt: finalStatus === 'COMPLETED' ? new Date() : null,
          tokenUsage: aiResult.token_usage || { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
          finalOutput: aiResult,
        },
      },
    );

    conv.messages.push({
      role: 'assistant',
      content: aiResult.reply,
      executionId: execution._id,
      structuredData: {
        route: aiResult.route,
        approvalIds: aiResult.approval_ids || [],
        recommendations: aiResult.recommendations || [],
        warnings: aiResult.warnings || [],
      },
    });
    conv.lastMessageAt = new Date();
    await conv.save();

    return {
      conversationId: String(conv._id),
      executionId: String(execution._id),
      status: finalStatus,
      result: aiResult,
    };
  } catch (err) {
    await AgentExecution.updateOne(
      { _id: execution._id },
      {
        $set: {
          status: 'FAILED',
          completedAt: new Date(),
          errorMessage: err.message,
        },
      },
    );
    throw err;
  }
}

export async function parseOrderAndAnalyze(organizationId, { text, customerId = null }, auth) {
  const conv = await createConversation(organizationId, auth.userId, 'AI Order Parser');
  return sendMessage(
    organizationId,
    conv._id,
    { message: text, mode: 'ORDER_PARSE', customerId },
    auth,
  );
}

export async function listExecutions(organizationId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { organizationId };
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    AgentExecution.find(filter)
      .populate('userId', 'firstName lastName email roleName')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AgentExecution.countDocuments(filter),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, total) };
}

export async function getExecutionDetails(organizationId, executionId) {
  const id = assertObjectId(executionId, 'executionId');
  const execution = await AgentExecution.findOne({ _id: id, organizationId })
    .populate('userId', 'firstName lastName email roleName')
    .populate('approvalIds')
    .lean();
  if (!execution) {
    throw new AppError('Agent execution not found', { statusCode: 404, code: 'NOT_FOUND' });
  }
  const toolCalls = await AgentToolCall.find({ organizationId, executionId: id })
    .sort({ createdAt: 1 })
    .lean();
  return { ...execution, toolCalls };
}

export async function forecastProductDemand(organizationId, productId, horizonDays = 14, auth) {
  const series = await toolHandlers.getSalesSeries(organizationId, auth, { productId, days: 90 });
  return callAiService(
    '/v1/analytics/forecast-demand',
    {
      product_id: String(productId),
      horizon_days: Math.min(90, Math.max(1, Number(horizonDays) || 14)),
      historical_series: series,
    },
    auth,
  );
}
