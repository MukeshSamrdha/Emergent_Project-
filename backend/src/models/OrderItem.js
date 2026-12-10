import mongoose from 'mongoose';

const orderItemSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    sku: { type: String, required: true },
    productName: { type: String, required: true },
    orderedQty: { type: Number, required: true, min: 1 },
    reservedQty: { type: Number, default: 0, min: 0 },
    fulfilledQty: { type: Number, default: 0, min: 0 },
    unitPrice: { type: Number, required: true, min: 0 },
    discountType: { type: String, enum: ['NONE', 'PERCENT', 'FIXED'], default: 'NONE' },
    discountValue: { type: Number, default: 0, min: 0 },
    taxRate: { type: Number, default: 0, min: 0 },
    taxAmount: { type: Number, default: 0, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);

orderItemSchema.index({ organizationId: 1, orderId: 1 });
orderItemSchema.index({ organizationId: 1, productId: 1 });

export const OrderItem = mongoose.model('OrderItem', orderItemSchema);
