import mongoose from 'mongoose';

const agentToolCallSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    executionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AgentExecution', required: true },
    agentName: { type: String, required: true },
    toolName: { type: String, required: true },
    arguments: { type: mongoose.Schema.Types.Mixed, default: {} },
    resultSummary: { type: mongoose.Schema.Types.Mixed, default: null },
    status: { type: String, enum: ['SUCCESS', 'DENIED', 'ERROR'], required: true },
    durationMs: { type: Number, default: 0 },
    errorMessage: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

agentToolCallSchema.index({ organizationId: 1, executionId: 1, createdAt: 1 });

export const AgentToolCall = mongoose.model('AgentToolCall', agentToolCallSchema);
