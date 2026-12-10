import Joi from 'joi';
import { ORDER_STATUSES } from '../models/Order.js';

export const createOrderSchema = Joi.object({
  customerId: Joi.string().hex().length(24).optional(),
  warehouseCode: Joi.string().max(20).default('MAIN'),
  source: Joi.string().valid('WEB', 'AI_PARSED', 'RETAILER_PORTAL').optional(),
  rawPromptText: Joi.string().max(2000).allow('').optional(),
  discountAmount: Joi.number().min(0).default(0),
  shippingFee: Joi.number().min(0).default(0),
  shippingAddress: Joi.string().max(400).allow('').optional(),
  notes: Joi.string().max(1000).allow('').optional(),
  submitImmediately: Joi.boolean().default(false),
  items: Joi.array()
    .items(
      Joi.object({
        productId: Joi.string().hex().length(24).required(),
        quantity: Joi.number().integer().min(1).required(),
        discountType: Joi.string().valid('NONE', 'PERCENT', 'FIXED').default('NONE'),
        discountValue: Joi.number().min(0).default(0),
      }),
    )
    .min(1)
    .required(),
});

export const transitionOrderSchema = Joi.object({
  targetStatus: Joi.string()
    .valid(...ORDER_STATUSES)
    .required(),
  reason: Joi.string().max(400).allow('').optional(),
  allowCreditOverride: Joi.boolean().default(false),
});

export const createPurchaseOrderSchema = Joi.object({
  supplierId: Joi.string().hex().length(24).required(),
  warehouseCode: Joi.string().max(20).default('MAIN'),
  expectedDeliveryDate: Joi.date().iso().optional(),
  notes: Joi.string().max(1000).allow('').optional(),
  recommendationReason: Joi.string().max(500).allow('').optional(),
  items: Joi.array()
    .items(
      Joi.object({
        productId: Joi.string().hex().length(24).required(),
        quantity: Joi.number().integer().min(1).required(),
        unitCost: Joi.number().min(0).optional(),
      }),
    )
    .min(1)
    .required(),
});

export const confirmPoSchema = Joi.object({
  expectedDeliveryDate: Joi.date().iso().optional(),
});

export const receivePoSchema = Joi.object({
  items: Joi.array()
    .items(
      Joi.object({
        productId: Joi.string().hex().length(24).required(),
        quantity: Joi.number().integer().min(1).required(),
      }),
    )
    .min(1)
    .required(),
});

export const rejectPoSchema = Joi.object({
  reason: Joi.string().max(400).allow('').optional(),
});
