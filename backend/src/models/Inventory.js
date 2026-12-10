import mongoose from 'mongoose';

const inventorySchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    warehouseCode: { type: String, default: 'MAIN', uppercase: true, trim: true },
    binLocation: { type: String, default: '', trim: true },
    onHandQty: { type: Number, default: 0, min: 0 },
    reservedQty: { type: Number, default: 0, min: 0 },
    lastCountedAt: { type: Date, default: null },
    lastAlertedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

inventorySchema.virtual('availableQty').get(function getAvailable() {
  return Math.max(0, (this.onHandQty || 0) - (this.reservedQty || 0));
});

inventorySchema.index({ organizationId: 1, productId: 1, warehouseCode: 1 }, { unique: true });
inventorySchema.index({ organizationId: 1, onHandQty: 1 });

export const Inventory = mongoose.model('Inventory', inventorySchema);
