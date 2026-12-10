import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    sku: { type: String, required: true, uppercase: true, trim: true, maxlength: 64 },
    barcode: { type: String, default: '', trim: true },
    description: { type: String, default: '', trim: true },
    unit: { type: String, default: 'pcs', trim: true },
    purchasePrice: { type: Number, required: true, min: 0 },
    sellingPrice: { type: Number, required: true, min: 0 },
    taxRate: { type: Number, default: 18, min: 0, max: 100 },
    reorderThreshold: { type: Number, default: 10, min: 0 },
    safetyStock: { type: Number, default: 5, min: 0 },
    preferredSupplierId: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

productSchema.index({ organizationId: 1, sku: 1 }, { unique: true });
productSchema.index({ organizationId: 1, name: 'text', sku: 'text' });

export const Product = mongoose.model('Product', productSchema);
