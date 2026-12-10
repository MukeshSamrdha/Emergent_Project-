import mongoose from 'mongoose';

export const INVENTORY_TX_TYPES = [
  'ADJUSTMENT_IN',
  'ADJUSTMENT_OUT',
  'RESERVATION',
  'RELEASE',
  'DEDUCTION',
  'RETURN_RESTOCK',
  'GOODS_RECEIPT',
];

const inventoryTransactionSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    inventoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Inventory', required: true },
    warehouseCode: { type: String, default: 'MAIN' },
    type: { type: String, enum: INVENTORY_TX_TYPES, required: true },
    quantityDelta: { type: Number, required: true },
    reservedDelta: { type: Number, required: true },
    onHandBefore: { type: Number, required: true },
    onHandAfter: { type: Number, required: true },
    reservedBefore: { type: Number, required: true },
    reservedAfter: { type: Number, required: true },
    referenceType: {
      type: String,
      enum: ['ORDER', 'PURCHASE_ORDER', 'MANUAL', 'RETURN'],
      default: 'MANUAL',
    },
    referenceId: { type: String, default: null },
    reason: { type: String, default: '', trim: true },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

inventoryTransactionSchema.index({ organizationId: 1, productId: 1, createdAt: -1 });
inventoryTransactionSchema.index({ organizationId: 1, referenceType: 1, referenceId: 1 });

export const InventoryTransaction = mongoose.model(
  'InventoryTransaction',
  inventoryTransactionSchema,
);
