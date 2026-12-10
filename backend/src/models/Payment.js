import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    amount: { type: Number, required: true, min: 0.01 },
    currency: { type: String, default: 'INR' },
    method: {
      type: String,
      enum: ['RAZORPAY', 'BANK_TRANSFER', 'CASH', 'CHEQUE'],
      required: true,
    },
    status: {
      type: String,
      enum: ['PENDING', 'CAPTURED', 'FAILED', 'REFUNDED'],
      default: 'PENDING',
    },
    providerOrderId: { type: String, default: undefined },
    providerPaymentId: { type: String, default: undefined },
    providerSignatureVerified: { type: Boolean, default: false },
    idempotencyKey: { type: String, default: undefined },
    referenceNumber: { type: String, default: '' },
    paidAt: { type: Date, default: null },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

paymentSchema.index(
  { organizationId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);
paymentSchema.index(
  { providerPaymentId: 1 },
  { unique: true, partialFilterExpression: { providerPaymentId: { $type: 'string' } } },
);
paymentSchema.index({ organizationId: 1, invoiceId: 1 });

export const Payment = mongoose.model('Payment', paymentSchema);
