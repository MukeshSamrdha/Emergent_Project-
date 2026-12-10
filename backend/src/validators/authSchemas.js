import Joi from 'joi';
import { ALL_ROLES } from '../constants/roles.js';

const emailField = Joi.string().email({ tlds: { allow: false } });

export const registerBusinessSchema = Joi.object({
  organizationName: Joi.string().min(2).max(140).required(),
  businessType: Joi.string().max(80).optional(),
  currency: Joi.string().length(3).uppercase().default('INR'),
  firstName: Joi.string().min(1).max(60).required(),
  lastName: Joi.string().min(1).max(60).required(),
  email: emailField.required(),
  password: Joi.string().min(10).max(128).required(),
  phone: Joi.string().max(25).allow('').optional(),
});

export const loginSchema = Joi.object({
  email: emailField.required(),
  password: Joi.string().required(),
});

export const verifyEmailSchema = Joi.object({
  token: Joi.string().min(16).required(),
});

export const forgotPasswordSchema = Joi.object({
  email: emailField.required(),
});

export const resetPasswordSchema = Joi.object({
  token: Joi.string().min(16).required(),
  newPassword: Joi.string().min(10).max(128).required(),
});

export const updateOrganizationSchema = Joi.object({
  name: Joi.string().min(2).max(140).optional(),
  businessType: Joi.string().max(80).optional(),
  taxId: Joi.string().max(60).allow('').optional(),
  currency: Joi.string().length(3).uppercase().optional(),
  timezone: Joi.string().max(60).optional(),
  address: Joi.object({
    line1: Joi.string().allow('').optional(),
    city: Joi.string().allow('').optional(),
    state: Joi.string().allow('').optional(),
    postalCode: Joi.string().allow('').optional(),
    country: Joi.string().allow('').optional(),
  }).optional(),
  settings: Joi.object({
    defaultTaxRate: Joi.number().min(0).max(100).optional(),
    invoicePrefix: Joi.string().max(12).optional(),
    poApprovalThreshold: Joi.number().min(0).optional(),
    lowStockCooldownHours: Joi.number().min(1).optional(),
    warehouses: Joi.array().items(Joi.string().min(1).max(20)).min(1).optional(),
  }).optional(),
});

export const onboardingSchema = Joi.object({
  taxId: Joi.string().max(60).allow('').optional(),
  currency: Joi.string().length(3).uppercase().default('INR'),
  timezone: Joi.string().max(60).default('Asia/Kolkata'),
  defaultTaxRate: Joi.number().min(0).max(100).default(18),
  warehouses: Joi.array().items(Joi.string().min(1).max(20)).default(['MAIN']),
  address: Joi.object({
    line1: Joi.string().allow('').optional(),
    city: Joi.string().allow('').optional(),
    state: Joi.string().allow('').optional(),
    postalCode: Joi.string().allow('').optional(),
    country: Joi.string().allow('').optional(),
  }).optional(),
});

export const inviteUserSchema = Joi.object({
  firstName: Joi.string().min(1).max(60).required(),
  lastName: Joi.string().min(1).max(60).required(),
  email: emailField.required(),
  role: Joi.string().valid(...ALL_ROLES.filter((r) => r !== 'SUPER_ADMIN')).required(),
  phone: Joi.string().max(25).allow('').optional(),
  linkedCustomerId: Joi.string().hex().length(24).optional(),
  linkedSupplierId: Joi.string().hex().length(24).optional(),
});

export const acceptInviteSchema = Joi.object({
  token: Joi.string().min(16).required(),
  password: Joi.string().min(10).max(128).required(),
  phone: Joi.string().max(25).allow('').optional(),
});

export const updateUserRoleSchema = Joi.object({
  role: Joi.string().valid(...ALL_ROLES.filter((r) => r !== 'SUPER_ADMIN')).required(),
});

export const updateUserStatusSchema = Joi.object({
  status: Joi.string().valid('ACTIVE', 'DEACTIVATED').required(),
});

export const updateProfileSchema = Joi.object({
  firstName: Joi.string().min(1).max(60).optional(),
  lastName: Joi.string().min(1).max(60).optional(),
  phone: Joi.string().max(25).allow('').optional(),
  currentPassword: Joi.string().optional(),
  newPassword: Joi.string().min(10).max(128).optional(),
});
