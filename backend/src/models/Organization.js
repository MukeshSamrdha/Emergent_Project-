import mongoose from 'mongoose';

const organizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 140 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    businessType: { type: String, default: 'WHOLESALE_DISTRIBUTION', trim: true },
    taxId: { type: String, default: '', trim: true },
    currency: { type: String, default: 'INR', uppercase: true, trim: true },
    timezone: { type: String, default: 'Asia/Kolkata', trim: true },
    address: {
      line1: { type: String, default: '' },
      city: { type: String, default: '' },
      state: { type: String, default: '' },
      postalCode: { type: String, default: '' },
      country: { type: String, default: 'India' },
    },
    settings: {
      defaultTaxRate: { type: Number, default: 18, min: 0, max: 100 },
      invoicePrefix: { type: String, default: 'INV' },
      poApprovalThreshold: { type: Number, default: 50000, min: 0 },
      lowStockCooldownHours: { type: Number, default: 24, min: 1 },
      warehouses: { type: [String], default: ['MAIN'] },
    },
    onboardingCompleted: { type: Boolean, default: false },
    status: { type: String, enum: ['ACTIVE', 'SUSPENDED'], default: 'ACTIVE', index: true },
  },
  { timestamps: true },
);

export const Organization = mongoose.model('Organization', organizationSchema);
