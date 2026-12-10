import mongoose from 'mongoose';

const supplierSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    companyName: { type: String, required: true, trim: true, maxlength: 160 },
    email: { type: String, default: '', lowercase: true, trim: true },
    phone: { type: String, default: '', trim: true },
    taxId: { type: String, default: '', trim: true },
    address: { type: String, default: '', trim: true },
    paymentTermsDays: { type: Number, default: 30, min: 0 },
    reliabilityScore: { type: Number, default: 85, min: 0, max: 100 },
    totalOrdersCount: { type: Number, default: 0, min: 0 },
    onTimeOrdersCount: { type: Number, default: 0, min: 0 },
    averageLeadTimeDays: { type: Number, default: 5, min: 0 },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
  },
  { timestamps: true },
);

supplierSchema.index({ organizationId: 1, companyName: 1 });
supplierSchema.index({ organizationId: 1, reliabilityScore: -1 });

export const Supplier = mongoose.model('Supplier', supplierSchema);
