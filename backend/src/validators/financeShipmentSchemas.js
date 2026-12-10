import Joi from 'joi';
import { SHIPMENT_STATUSES } from '../models/Shipment.js';

export const createInvoiceSchema = Joi.object({
  orderId: Joi.string().hex().length(24).required(),
  dueDate: Joi.date().iso().optional(),
});

export const sendReminderSchema = Joi.object({
  message: Joi.string().max(1000).allow('').optional(),
});

export const manualPaymentSchema = Joi.object({
  invoiceId: Joi.string().hex().length(24).required(),
  amount: Joi.number().positive().required(),
  method: Joi.string().valid('BANK_TRANSFER', 'CASH', 'CHEQUE').required(),
  referenceNumber: Joi.string().max(120).allow('').optional(),
});

export const createRazorpayOrderSchema = Joi.object({
  invoiceId: Joi.string().hex().length(24).required(),
});

export const verifyRazorpaySchema = Joi.object({
  invoiceId: Joi.string().hex().length(24).required(),
  razorpayOrderId: Joi.string().required(),
  razorpayPaymentId: Joi.string().required(),
  razorpaySignature: Joi.string().required(),
});

export const createShipmentSchema = Joi.object({
  orderId: Joi.string().hex().length(24).required(),
  carrierName: Joi.string().max(100).optional(),
  driverName: Joi.string().max(100).allow('').optional(),
  driverPhone: Joi.string().max(25).allow('').optional(),
  vehicleNumber: Joi.string().max(40).allow('').optional(),
  trackingNumber: Joi.string().max(80).allow('').optional(),
  estimatedDeliveryAt: Joi.date().iso().optional(),
  dispatchImmediately: Joi.boolean().default(false),
  items: Joi.array()
    .items(
      Joi.object({
        orderItemId: Joi.string().hex().length(24).required(),
        quantity: Joi.number().integer().min(1).required(),
      }),
    )
    .optional(),
});

export const updateShipmentStatusSchema = Joi.object({
  status: Joi.string()
    .valid(...SHIPMENT_STATUSES)
    .required(),
  failureReason: Joi.string().max(400).allow('').optional(),
});
