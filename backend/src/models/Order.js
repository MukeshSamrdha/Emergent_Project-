import mongoose from 'mongoose';

export const ORDER_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'VALIDATED',
  'APPROVED',
  'PROCESSING',
  'READY_FOR_DISPATCH',
  'SHIPPED',
  'PARTIALLY_DELIVERED',
  'DELIVERED',
  'CANCELLED',
  'RETURNED',
];

const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, enum: ORDER_STATUSES, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reason: { type: String, default: '' },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    orderNumber: { type: String, required: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    status: { type: String, enum: ORDER_STATUSES, default: 'DRAFT' },
    source: { type: String, enum: ['WEB', 'AI_PARSED', 'RETAILER_PORTAL'], default: 'WEB' },
    rawPromptText: { type: String, default: '' },
    warehouseCode: { type: String, default: 'MAIN', uppercase: true },
    subtotal: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    taxAmount: { type: Number, default: 0, min: 0 },
    shippingFee: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    shippingAddress: { type: String, default: '' },
    notes: { type: String, default: '' },
    idempotencyKey: { type: String, default: undefined },
    statusHistory: { type: [statusHistorySchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

orderSchema.index({ organizationId: 1, orderNumber: 1 }, { unique: true });
orderSchema.index(
  { organizationId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);
orderSchema.index({ organizationId: 1, customerId: 1, createdAt: -1 });
orderSchema.index({ organizationId: 1, status: 1 });

export const Order = mongoose.model('Order', orderSchema);
