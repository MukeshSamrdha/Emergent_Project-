import crypto from 'node:crypto';
import { ROLES } from '../constants/roles.js';
import { Approval } from '../models/Approval.js';
import { AgentExecution } from '../models/AgentExecution.js';
import { AppError } from '../utils/AppError.js';
import { assertObjectId, buildPaginationMeta, parsePagination } from '../utils/dbHelpers.js';
import { recordAudit } from './auditService.js';
import { createNotification } from './notificationService.js';
import * as procurementService from './procurementService.js';
import * as orderService from './orderService.js';
import * as financeService from './financeService.js';
import * as inventoryService from './inventoryService.js';

export function computePayloadHash(payload) {
  return crypto.createHash('sha256').update(JSON.stringify(payload || {})).digest('hex');
}

export async function createApprovalProposal({
  organizationId,
  actionType,
  title,
  summary,
  reasoningFactors = [],
  proposedPayload,
  targetEntityType = null,
  targetEntityId = null,
  agentExecutionId = null,
  requestedByUserId = null,
  requestedByAgent = 'SUPERVISOR_AGENT',
}) {
  const approval = await Approval.create({
    organizationId,
    actionType,
    status: 'PENDING',
    title,
    summary,
    reasoningFactors,
    proposedPayload,
    payloadHash: computePayloadHash(proposedPayload),
    targetEntityType,
    targetEntityId: targetEntityId ? String(targetEntityId) : null,
    agentExecutionId: agentExecutionId ? assertObjectId(agentExecutionId, 'agentExecutionId') : null,
    requestedByUserId,
    requestedByAgent,
  });

  if (agentExecutionId) {
    await AgentExecution.updateOne(
      { _id: agentExecutionId, organizationId },
      { $addToSet: { approvalIds: approval._id }, $set: { status: 'WAITING_FOR_APPROVAL' } },
    );
  }

  await createNotification({
    organizationId,
    recipientRoles: [ROLES.BUSINESS_OWNER, ROLES.BUSINESS_ADMIN, ROLES.PROCUREMENT_MANAGER],
    type: 'AI_RECOMMENDATION',
    title: `Approval Required: ${title}`,
    message: summary,
    severity: 'WARNING',
    entityType: 'Approval',
    entityId: approval._id,
  });

  return approval.toObject();
}

export async function listApprovals(organizationId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { organizationId };
  if (query.status) filter.status = query.status;
  if (query.actionType) filter.actionType = query.actionType;

  const [items, total] = await Promise.all([
    Approval.find(filter)
      .populate('requestedByUserId', 'firstName lastName email')
      .populate('reviewedByUserId', 'firstName lastName email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Approval.countDocuments(filter),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, total) };
}

export async function getApprovalById(organizationId, approvalId) {
  const id = assertObjectId(approvalId, 'approvalId');
  const approval = await Approval.findOne({ _id: id, organizationId })
    .populate('requestedByUserId', 'firstName lastName email')
    .populate('reviewedByUserId', 'firstName lastName email')
    .lean();
  if (!approval) throw new AppError('Approval not found', { statusCode: 404, code: 'NOT_FOUND' });
  return approval;
}

async function syncExecutionAfterApprovalResolution(organizationId, executionId) {
  if (!executionId) return;
  const pendingCount = await Approval.countDocuments({
    organizationId,
    agentExecutionId: executionId,
    status: 'PENDING',
  });
  if (pendingCount === 0) {
    await AgentExecution.updateOne(
      { _id: executionId, organizationId, status: 'WAITING_FOR_APPROVAL' },
      { $set: { status: 'COMPLETED', completedAt: new Date() } },
    );
  }
}

export async function approveRequest(organizationId, approvalId, { reviewNotes = '' } = {}, auth) {
  const id = assertObjectId(approvalId, 'approvalId');
  const approval = await Approval.findOne({ _id: id, organizationId });
  if (!approval) throw new AppError('Approval not found', { statusCode: 404, code: 'NOT_FOUND' });

  if (approval.status !== 'PENDING') {
    throw new AppError(`Approval is already in status ${approval.status}`, {
      statusCode: 422,
      code: 'APPROVAL_ALREADY_RESOLVED',
    });
  }

  if (approval.expiresAt && approval.expiresAt < new Date()) {
    approval.status = 'EXPIRED';
    await approval.save();
    throw new AppError('Approval request has expired', { statusCode: 422, code: 'APPROVAL_EXPIRED' });
  }

  const expectedHash = computePayloadHash(approval.proposedPayload);
  if (expectedHash !== approval.payloadHash) {
    throw new AppError('Approval payload integrity check failed', {
      statusCode: 409,
      code: 'PAYLOAD_INTEGRITY_MISMATCH',
    });
  }

  let executionResult;
  try {
    switch (approval.actionType) {
      case 'CREATE_PURCHASE_ORDER':
        executionResult = await procurementService.approvePurchaseOrder(
          organizationId,
          approval.targetEntityId,
          auth,
        );
        break;

      case 'CONFIRM_ORDER_DRAFT':
        executionResult = await orderService.transitionOrderStatus(
          organizationId,
          approval.targetEntityId,
          { targetStatus: 'SUBMITTED', reason: 'Order draft approved via Approval Centre' },
          auth,
        );
        break;

      case 'SEND_PAYMENT_REMINDER':
        executionResult = await financeService.sendPaymentReminder(
          organizationId,
          approval.proposedPayload.invoiceId,
          approval.proposedPayload.message,
          auth,
        );
        break;

      case 'STOCK_ADJUSTMENT':
        executionResult = await inventoryService.applyMovement({
          organizationId,
          productId: approval.proposedPayload.productId,
          warehouseCode: approval.proposedPayload.warehouseCode || 'MAIN',
          type: approval.proposedPayload.type,
          quantity: approval.proposedPayload.quantity,
          referenceType: 'MANUAL',
          reason: approval.proposedPayload.reason || 'Approved AI adjustment',
          performedBy: auth.userId,
        });
        break;

      default:
        throw new AppError(`Unsupported approval action type: ${approval.actionType}`, {
          statusCode: 400,
          code: 'UNSUPPORTED_APPROVAL_ACTION',
        });
    }

    approval.status = 'EXECUTED';
    approval.reviewedByUserId = auth.userId;
    approval.reviewNotes = reviewNotes;
    approval.reviewedAt = new Date();
    approval.executedAt = new Date();
    await approval.save();

    await recordAudit({
      organizationId,
      actorUserId: auth.userId,
      actorRole: auth.role,
      actorType: 'AGENT_APPROVED',
      action: `APPROVAL_EXECUTED_${approval.actionType}`,
      entityType: approval.targetEntityType || 'Approval',
      entityId: approval.targetEntityId || approval._id,
      afterState: { approvalId: String(approval._id), status: 'EXECUTED' },
      metadata: {
        agentExecutionId: approval.agentExecutionId ? String(approval.agentExecutionId) : null,
        requestedByAgent: approval.requestedByAgent,
      },
    });

    await syncExecutionAfterApprovalResolution(organizationId, approval.agentExecutionId);

    return { approval: approval.toObject(), executionResult };
  } catch (err) {
    approval.status = 'EXECUTION_FAILED';
    approval.reviewedByUserId = auth.userId;
    approval.reviewNotes = `${reviewNotes ? `${reviewNotes} | ` : ''}Execution error: ${err.message}`;
    approval.reviewedAt = new Date();
    await approval.save();
    throw err;
  }
}

export async function rejectRequest(organizationId, approvalId, { reviewNotes = '' } = {}, auth) {
  const id = assertObjectId(approvalId, 'approvalId');
  const approval = await Approval.findOne({ _id: id, organizationId });
  if (!approval) throw new AppError('Approval not found', { statusCode: 404, code: 'NOT_FOUND' });

  if (approval.status !== 'PENDING') {
    throw new AppError(`Approval is already in status ${approval.status}`, {
      statusCode: 422,
      code: 'APPROVAL_ALREADY_RESOLVED',
    });
  }

  if (approval.actionType === 'CREATE_PURCHASE_ORDER' && approval.targetEntityId) {
    await procurementService.rejectPurchaseOrder(
      organizationId,
      approval.targetEntityId,
      reviewNotes || 'Rejected in Approval Centre',
      auth,
    );
  }

  approval.status = 'REJECTED';
  approval.reviewedByUserId = auth.userId;
  approval.reviewNotes = reviewNotes;
  approval.reviewedAt = new Date();
  await approval.save();

  await recordAudit({
    organizationId,
    actorUserId: auth.userId,
    actorRole: auth.role,
    actorType: 'USER',
    action: `APPROVAL_REJECTED_${approval.actionType}`,
    entityType: approval.targetEntityType || 'Approval',
    entityId: approval.targetEntityId || approval._id,
    afterState: { approvalId: String(approval._id), status: 'REJECTED', reviewNotes },
  });

  await syncExecutionAfterApprovalResolution(organizationId, approval.agentExecutionId);

  return approval.toObject();
}
