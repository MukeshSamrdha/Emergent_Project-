import mongoose from 'mongoose';

const supplierProductSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    supplierId: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    supplierSku: { type: String, default: '', trim: true },
    unitCost: { type: Number, required: true, min: 0 },
    moq: { type: Number, default: 1, min: 1 },
    leadTimeDays: { type: Number, default: 5, min: 1 },
    isPreferred: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

supplierProductSchema.index({ organizationId: 1, supplierId: 1, productId: 1 }, { unique: true });
supplierProductSchema.index({ organizationId: 1, productId: 1, isActive: 1, unitCost: 1 });

export const SupplierProduct = mongoose.model('SupplierProduct', supplierProductSchema);
