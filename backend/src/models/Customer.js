import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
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
    billingAddress: { type: String, default: '', trim: true },
    shippingAddress: { type: String, default: '', trim: true },
    creditLimit: { type: Number, default: 100000, min: 0 },
    outstandingBalance: { type: Number, default: 0, min: 0 },
    paymentTermsDays: { type: Number, default: 30, min: 0 },
    rating: { type: Number, default: 4, min: 1, max: 5 },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE', 'CREDIT_HOLD'], default: 'ACTIVE' },
  },
  { timestamps: true },
);

customerSchema.index({ organizationId: 1, companyName: 1 });
customerSchema.index({ organizationId: 1, email: 1 });

export const Customer = mongoose.model('Customer', customerSchema);
