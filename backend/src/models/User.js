import mongoose from 'mongoose';
import { ALL_ROLES } from '../constants/roles.js';

const userSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
      index: true,
    },
    roleName: { type: String, enum: ALL_ROLES, required: true },
    firstName: { type: String, required: true, trim: true, maxlength: 60 },
    lastName: { type: String, required: true, trim: true, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, default: null, select: false },
    phone: { type: String, default: '', trim: true },
    emailVerified: { type: Boolean, default: false },
    emailVerifyTokenHash: { type: String, default: null, select: false },
    emailVerifyExpiresAt: { type: Date, default: null },
    passwordResetTokenHash: { type: String, default: null, select: false },
    passwordResetExpiresAt: { type: Date, default: null },
    inviteTokenHash: { type: String, default: null, select: false },
    inviteExpiresAt: { type: Date, default: null },
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    status: { type: String, enum: ['ACTIVE', 'INVITED', 'DEACTIVATED'], default: 'ACTIVE' },
    linkedCustomerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
    linkedSupplierId: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true },
);

userSchema.index({ organizationId: 1, roleName: 1 });
userSchema.index({ organizationId: 1, status: 1 });

export const User = mongoose.model('User', userSchema);
