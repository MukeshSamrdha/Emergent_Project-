import Joi from 'joi';

export const categorySchema = Joi.object({
  name: Joi.string().min(2).max(100).required(),
  description: Joi.string().max(400).allow('').optional(),
  isActive: Joi.boolean().optional(),
});

export const createProductSchema = Joi.object({
  categoryId: Joi.string().hex().length(24).allow(null, '').optional(),
  name: Joi.string().min(2).max(160).required(),
  sku: Joi.string().min(2).max(64).required(),
  barcode: Joi.string().max(64).allow('').optional(),
  description: Joi.string().max(1000).allow('').optional(),
  unit: Joi.string().max(20).default('pcs'),
  purchasePrice: Joi.number().min(0).required(),
  sellingPrice: Joi.number().min(0).required(),
  taxRate: Joi.number().min(0).max(100).default(18),
  reorderThreshold: Joi.number().integer().min(0).default(10),
  safetyStock: Joi.number().integer().min(0).default(5),
  preferredSupplierId: Joi.string().hex().length(24).allow(null, '').optional(),
  warehouseCode: Joi.string().max(20).default('MAIN'),
  binLocation: Joi.string().max(40).allow('').optional(),
  initialStock: Joi.number().integer().min(0).default(0),
});

export const updateProductSchema = Joi.object({
  categoryId: Joi.string().hex().length(24).allow(null).optional(),
  name: Joi.string().min(2).max(160).optional(),
  sku: Joi.string().min(2).max(64).optional(),
  barcode: Joi.string().max(64).allow('').optional(),
  description: Joi.string().max(1000).allow('').optional(),
  unit: Joi.string().max(20).optional(),
  purchasePrice: Joi.number().min(0).optional(),
  sellingPrice: Joi.number().min(0).optional(),
  taxRate: Joi.number().min(0).max(100).optional(),
  reorderThreshold: Joi.number().integer().min(0).optional(),
  safetyStock: Joi.number().integer().min(0).optional(),
  preferredSupplierId: Joi.string().hex().length(24).allow(null).optional(),
  isActive: Joi.boolean().optional(),
});

export const adjustInventorySchema = Joi.object({
  productId: Joi.string().hex().length(24).required(),
  warehouseCode: Joi.string().max(20).default('MAIN'),
  type: Joi.string().valid('ADJUSTMENT_IN', 'ADJUSTMENT_OUT').required(),
  quantity: Joi.number().integer().min(1).required(),
  reason: Joi.string().min(3).max(300).required(),
});

const emailField = Joi.string().email({ tlds: { allow: false } });

export const customerSchema = Joi.object({
  name: Joi.string().min(2).max(120).required(),
  companyName: Joi.string().min(2).max(160).required(),
  email: emailField.allow('').optional(),
  phone: Joi.string().max(25).allow('').optional(),
  taxId: Joi.string().max(60).allow('').optional(),
  billingAddress: Joi.string().max(400).allow('').optional(),
  shippingAddress: Joi.string().max(400).allow('').optional(),
  creditLimit: Joi.number().min(0).default(100000),
  paymentTermsDays: Joi.number().integer().min(0).default(30),
  rating: Joi.number().min(1).max(5).default(4),
  status: Joi.string().valid('ACTIVE', 'INACTIVE', 'CREDIT_HOLD').default('ACTIVE'),
});

export const updateCustomerSchema = customerSchema.fork(
  ['name', 'companyName'],
  (s) => s.optional(),
);

export const supplierSchema = Joi.object({
  name: Joi.string().min(2).max(120).required(),
  companyName: Joi.string().min(2).max(160).required(),
  email: emailField.allow('').optional(),
  phone: Joi.string().max(25).allow('').optional(),
  taxId: Joi.string().max(60).allow('').optional(),
  address: Joi.string().max(400).allow('').optional(),
  paymentTermsDays: Joi.number().integer().min(0).default(30),
  reliabilityScore: Joi.number().min(0).max(100).default(85),
  averageLeadTimeDays: Joi.number().min(1).default(5),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').default('ACTIVE'),
});

export const updateSupplierSchema = supplierSchema.fork(
  ['name', 'companyName'],
  (s) => s.optional(),
);

export const supplierProductSchema = Joi.object({
  productId: Joi.string().hex().length(24).required(),
  supplierSku: Joi.string().max(64).allow('').optional(),
  unitCost: Joi.number().min(0).required(),
  moq: Joi.number().integer().min(1).default(1),
  leadTimeDays: Joi.number().integer().min(1).default(5),
  isPreferred: Joi.boolean().default(false),
  isActive: Joi.boolean().default(true),
});
