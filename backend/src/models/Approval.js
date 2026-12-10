import mongoose from 'mongoose';

export const APPROVAL_ACTION_TYPES = [
  'CREATE_PURCHASE_ORDER',
  'CONFIRM_ORDER_DRAFT',
  'SEND_PAYMENT_REMINDER',
  'STOCK_ADJUSTMENT',
];

export const APPROVAL_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'EXECUTED',
  'EXECUTION_FAILED',
];

const approvalSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    actionType: { type: String, enum: APPROVAL_ACTION_TYPES, required: true },
    status: { type: String, enum: APPROVAL_STATUSES, default: 'PENDING' },
    title: { type: String, required: true, trim: true },
    summary: { type: String, required: true, trim: true },
    reasoningFactors: { type: [String], default: [] },
    proposedPayload: { type: mongoose.Schema.Types.Mixed, required: true },
    payloadHash: { type: String, required: true },
    targetEntityType: { type: String, default: null },
    targetEntityId: { type: String, default: null },
    agentExecutionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AgentExecution', default: null },
    requestedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    requestedByAgent: { type: String, default: 'SUPERVISOR_AGENT' },
    reviewedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewNotes: { type: String, default: '' },
    reviewedAt: { type: Date, default: null },
    executedAt: { type: Date, default: null },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  },
  { timestamps: true },
);

approvalSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
approvalSchema.index({ agentExecutionId: 1 });

export const Approval = mongoose.model('Approval', approvalSchema);
