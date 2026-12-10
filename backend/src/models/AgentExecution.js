import mongoose from 'mongoose';

export const EXECUTION_STATUSES = [
  'PENDING',
  'RUNNING',
  'WAITING_FOR_APPROVAL',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
];

const agentExecutionSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', default: null },
    requestId: { type: String, default: '' },
    supervisorRoute: { type: [String], default: [] },
    agentName: { type: String, default: 'SUPERVISOR_AGENT' },
    taskDescription: { type: String, required: true },
    status: { type: String, enum: EXECUTION_STATUSES, default: 'PENDING' },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    retryCount: { type: Number, default: 0 },
    tokenUsage: {
      promptTokens: { type: Number, default: 0 },
      completionTokens: { type: Number, default: 0 },
      totalTokens: { type: Number, default: 0 },
    },
    approvalIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Approval' }],
    finalOutput: { type: mongoose.Schema.Types.Mixed, default: null },
    errorMessage: { type: String, default: null },
  },
  { timestamps: true },
);

agentExecutionSchema.index({ organizationId: 1, createdAt: -1 });
agentExecutionSchema.index({ organizationId: 1, status: 1 });

export const AgentExecution = mongoose.model('AgentExecution', agentExecutionSchema);
