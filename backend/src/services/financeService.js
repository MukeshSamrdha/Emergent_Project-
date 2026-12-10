import crypto from 'node:crypto';
import { ROLES } from '../constants/roles.js';
import { env } from '../config/env.js';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';
import { Order } from '../models/Order.js';
import { Customer } from '../models/Customer.js';
import { Organization } from '../models/Organization.js';
import { getNextSequenceNumber } from '../models/Counter.js';
import { AppError } from '../utils/AppError.js';
import {
  assertObjectId,
  buildPaginationMeta,
  parsePagination,
  round2,
  runInTransaction,
} from '../utils/dbHelpers.js';
import { recordAudit } from './auditService.js';
import { createNotification } from './notificationService.js';
import { sendEmail } from './emailService.js';

function timingSafeHexEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function resolveInvoiceStatus(invoice) {
  if (invoice.status === 'VOID' || invoice.status === 'DRAFT') return invoice.status;
  if (invoice.balanceDue <= 0) return 'PAID';
  if (invoice.dueDate && new Date(invoice.dueDate) < new Date()) return 'OVERDUE';
  if (invoice.amountPaid > 0) return 'PARTIALLY_PAID';
  return 'ISSUED';
}

export async function listInvoices(organizationId, query = {}, auth = null) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { organizationId };
  if (auth?.role === ROLES.RETAILER) {
    if (!auth.linkedCustomerId) return { items: [], meta: buildPaginationMeta(page, limit, 0) };
    filter.customerId = auth.linkedCustomerId;
  } else if (query.customerId) {
    filter.customerId = assertObjectId(query.customerId, 'customerId');
  }
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    Invoice.find(filter)
      .populate('customerId', 'name companyName email')
      .populate('orderId', 'orderNumber status')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(filter),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, total) };
}

export async function getInvoiceById(organizationId, invoiceId, auth = null) {
  const id = assertObjectId(invoiceId, 'invoiceId');
  const filter = { _id: id, organizationId };
  if (auth?.role === ROLES.RETAILER) filter.customerId = auth.linkedCustomerId;

  const invoice = await Invoice.findOne(filter)
    .populate('customerId', 'name companyName email phone billingAddress')
    .populate('orderId', 'orderNumber status')
    .lean();
  if (!invoice) throw new AppError('Invoice not found', { statusCode: 404, code: 'NOT_FOUND' });

  const payments = await Payment.find({ organizationId, invoiceId: invoice._id })
    .sort({ createdAt: -1 })
    .lean();

  return { ...invoice, payments };
}

export async function createInvoiceFromOrder(organizationId, orderId, { dueDate } = {}, auth) {
  const ordId = assertObjectId(orderId, 'orderId');

  return runInTransaction(async (session) => {
    const order = await Order.findOne({ _id: ordId, organizationId }).session(session).lean();
    if (!order) throw new AppError('Order not found', { statusCode: 404, code: 'NOT_FOUND' });

    const eligibleStatuses = [
      'APPROVED',
      'PROCESSING',
      'READY_FOR_DISPATCH',
      'SHIPPED',
      'PARTIALLY_DELIVERED',
      'DELIVERED',
    ];
    if (!eligibleStatuses.includes(order.status)) {
      throw new AppError(`Cannot invoice order in status ${order.status}`, {
        statusCode: 422,
        code: 'ORDER_NOT_INVOICEABLE',
      });
    }

    const existingInvoice = await Invoice.findOne({
      organizationId,
      orderId: order._id,
      status: { $ne: 'VOID' },
    })
      .session(session)
      .lean();
    if (existingInvoice) {
      throw new AppError('An active invoice already exists for this order', {
        statusCode: 409,
        code: 'INVOICE_ALREADY_EXISTS',
      });
    }

    const customer = await Customer.findOne({ _id: order.customerId, organizationId }).session(session);
    const invoiceNumber = await getNextSequenceNumber(organizationId, 'INVOICE', session);
    const termsDays = customer?.paymentTermsDays ?? 30;
    const computedDueDate = dueDate
      ? new Date(dueDate)
      : new Date(Date.now() + termsDays * 24 * 60 * 60 * 1000);

    const status = computedDueDate < new Date() ? 'OVERDUE' : 'ISSUED';
    const [invoice] = await Invoice.create(
      [
        {
          organizationId,
          invoiceNumber,
          orderId: order._id,
          customerId: order.customerId,
          issueDate: new Date(),
          dueDate: computedDueDate,
          subtotal: order.subtotal,
          discountAmount: order.discountAmount,
          taxAmount: order.taxAmount,
          totalAmount: order.totalAmount,
          amountPaid: 0,
          balanceDue: order.totalAmount,
          status,
          createdBy: auth.userId,
        },
      ],
      { session },
    );

    await Customer.updateOne(
      { _id: order.customerId, organizationId },
      { $inc: { outstandingBalance: order.totalAmount } },
      { session },
    );

    await recordAudit({
      organizationId,
      actorUserId: auth.userId,
      actorRole: auth.role,
      action: 'INVOICE_CREATED',
      entityType: 'Invoice',
      entityId: invoice._id,
      afterState: { invoiceNumber, totalAmount: invoice.totalAmount },
      session,
    });

    return invoice.toObject();
  });
}

export async function voidInvoice(organizationId, invoiceId, auth) {
  const id = assertObjectId(invoiceId, 'invoiceId');
  return runInTransaction(async (session) => {
    const invoice = await Invoice.findOne({ _id: id, organizationId }).session(session);
    if (!invoice) throw new AppError('Invoice not found', { statusCode: 404, code: 'NOT_FOUND' });
    if (invoice.amountPaid > 0) {
      throw new AppError('Cannot void an invoice with recorded payments', {
        statusCode: 422,
        code: 'INVOICE_HAS_PAYMENTS',
      });
    }
    if (invoice.status === 'VOID') return invoice.toObject();

    const prevBalance = invoice.balanceDue;
    invoice.status = 'VOID';
    invoice.balanceDue = 0;
    await invoice.save({ session });

    await Customer.updateOne(
      { _id: invoice.customerId, organizationId },
      { $inc: { outstandingBalance: -prevBalance } },
      { session },
    );

    await recordAudit({
      organizationId,
      actorUserId: auth.userId,
      actorRole: auth.role,
      action: 'INVOICE_VOIDED',
      entityType: 'Invoice',
      entityId: invoice._id,
      session,
    });

    return invoice.toObject();
  });
}

async function applyCapturedPayment({
  organizationId,
  invoiceId,
  amount,
  method,
  providerOrderId,
  providerPaymentId,
  providerSignatureVerified = false,
  idempotencyKey,
  referenceNumber = '',
  recordedBy = null,
}) {
  return runInTransaction(async (session) => {
    if (idempotencyKey) {
      const dup = await Payment.findOne({ organizationId, idempotencyKey }).session(session).lean();
      if (dup) return { payment: dup, deduplicated: true };
    }
    if (providerPaymentId) {
      const dupProvider = await Payment.findOne({ providerPaymentId }).session(session).lean();
      if (dupProvider) return { payment: dupProvider, deduplicated: true };
    }

    const invoice = await Invoice.findOne({ _id: invoiceId, organizationId }).session(session);
    if (!invoice) throw new AppError('Invoice not found', { statusCode: 404, code: 'NOT_FOUND' });
    if (invoice.status === 'VOID' || invoice.status === 'PAID') {
      throw new AppError(`Invoice cannot accept payments in status ${invoice.status}`, {
        statusCode: 422,
        code: 'INVOICE_NOT_PAYABLE',
      });
    }

    const payAmount = round2(amount);
    if (payAmount <= 0 || payAmount > invoice.balanceDue + 0.01) {
      throw new AppError(
        `Payment amount (${payAmount}) must be between 0.01 and balanceDue (${invoice.balanceDue})`,
        { statusCode: 400, code: 'INVALID_PAYMENT_AMOUNT' },
      );
    }

    const appliedAmount = Math.min(payAmount, invoice.balanceDue);
    const [payment] = await Payment.create(
      [
        {
          organizationId,
          invoiceId: invoice._id,
          customerId: invoice.customerId,
          amount: appliedAmount,
          method,
          status: 'CAPTURED',
          providerOrderId: providerOrderId || undefined,
          providerPaymentId: providerPaymentId || undefined,
          providerSignatureVerified,
          idempotencyKey: idempotencyKey || undefined,
          referenceNumber,
          paidAt: new Date(),
          recordedBy,
        },
      ],
      { session },
    );

    invoice.amountPaid = round2(invoice.amountPaid + appliedAmount);
    invoice.balanceDue = Math.max(0, round2(invoice.totalAmount - invoice.amountPaid));
    invoice.status = resolveInvoiceStatus(invoice);
    await invoice.save({ session });

    await Customer.updateOne(
      { _id: invoice.customerId, organizationId },
      { $inc: { outstandingBalance: -appliedAmount } },
      { session },
    );

    await createNotification({
      organizationId,
      recipientRoles: [ROLES.BUSINESS_OWNER, ROLES.FINANCE_MANAGER],
      type: 'PAYMENT_RECEIVED',
      title: `Payment received for ${invoice.invoiceNumber}`,
      message: `Captured ${appliedAmount} via ${method}. Remaining balance: ${invoice.balanceDue}.`,
      entityType: 'Invoice',
      entityId: invoice._id,
      session,
    });

    await recordAudit({
      organizationId,
      actorUserId: recordedBy,
      actorRole: recordedBy ? 'USER' : 'SYSTEM',
      action: 'PAYMENT_CAPTURED',
      entityType: 'Payment',
      entityId: payment._id,
      afterState: {
        invoiceNumber: invoice.invoiceNumber,
        amount: appliedAmount,
        method,
        invoiceStatus: invoice.status,
      },
      session,
    });

    return { payment: payment.toObject(), invoice: invoice.toObject(), deduplicated: false };
  });
}

export async function recordManualPayment(organizationId, payload, auth, idempotencyKey = null) {
  const invoiceId = assertObjectId(payload.invoiceId, 'invoiceId');
  return applyCapturedPayment({
    organizationId,
    invoiceId,
    amount: payload.amount,
    method: payload.method,
    idempotencyKey,
    referenceNumber: payload.referenceNumber || '',
    recordedBy: auth.userId,
  });
}

export async function createRazorpayOrder(organizationId, invoiceId, auth) {
  const id = assertObjectId(invoiceId, 'invoiceId');
  const filter = { _id: id, organizationId };
  if (auth.role === ROLES.RETAILER) filter.customerId = auth.linkedCustomerId;

  const invoice = await Invoice.findOne(filter).lean();
  if (!invoice) throw new AppError('Invoice not found', { statusCode: 404, code: 'NOT_FOUND' });
  if (invoice.balanceDue <= 0 || invoice.status === 'VOID') {
    throw new AppError('Invoice has no payable balance', {
      statusCode: 422,
      code: 'INVOICE_NOT_PAYABLE',
    });
  }

  const org = await Organization.findById(organizationId).lean();
  const amountPaise = Math.round(invoice.balanceDue * 100);
  const currency = org?.currency || 'INR';

  let providerOrderId;
  let testMode = false;

  if (env.razorpayKeyId && env.razorpayKeySecret && !env.razorpayKeyId.startsWith('rzp_test_mock')) {
    const authToken = Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString('base64');
    const resp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency,
        receipt: invoice.invoiceNumber,
        notes: { organizationId: String(organizationId), invoiceId: String(invoice._id) },
      }),
    });
    if (!resp.ok) {
      throw new AppError('Razorpay order creation failed', {
        statusCode: 502,
        code: 'PAYMENT_GATEWAY_ERROR',
      });
    }
    const rzpOrder = await resp.json();
    providerOrderId = rzpOrder.id;
  } else {
    testMode = true;
    providerOrderId = `order_rzp_test_${crypto.randomBytes(8).toString('hex')}`;
  }

  await Payment.create({
    organizationId,
    invoiceId: invoice._id,
    customerId: invoice.customerId,
    amount: invoice.balanceDue,
    currency,
    method: 'RAZORPAY',
    status: 'PENDING',
    providerOrderId,
    recordedBy: auth.userId,
  });

  return {
    providerOrderId,
    amount: invoice.balanceDue,
    amountPaise,
    currency,
    invoiceId: String(invoice._id),
    invoiceNumber: invoice.invoiceNumber,
    keyId: env.razorpayKeyId || 'rzp_test_mock',
    testMode,
  };
}

export async function verifyRazorpayPayment(
  organizationId,
  { invoiceId, razorpayOrderId, razorpayPaymentId, razorpaySignature },
  auth,
) {
  const secret = process.env.RAZORPAY_KEY_SECRET || env.razorpayKeySecret;
  if (!secret) {
    throw new AppError('Razorpay key secret not configured for signature verification', {
      statusCode: 500,
      code: 'PAYMENT_CONFIG_MISSING',
    });
  }

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  if (!timingSafeHexEqual(razorpaySignature, expectedSig)) {
    throw new AppError('Invalid Razorpay payment signature', {
      statusCode: 400,
      code: 'INVALID_PAYMENT_SIGNATURE',
    });
  }

  const pending = await Payment.findOne({
    organizationId,
    invoiceId: assertObjectId(invoiceId, 'invoiceId'),
    providerOrderId: razorpayOrderId,
  }).lean();

  if (!pending) {
    throw new AppError('Matching payment order not found', {
      statusCode: 404,
      code: 'PAYMENT_ORDER_NOT_FOUND',
    });
  }

  return applyCapturedPayment({
    organizationId,
    invoiceId: pending.invoiceId,
    amount: pending.amount,
    method: 'RAZORPAY',
    providerOrderId: razorpayOrderId,
    providerPaymentId: razorpayPaymentId,
    providerSignatureVerified: true,
    idempotencyKey: `rzp_${razorpayPaymentId}`,
    recordedBy: auth.userId,
  });
}

export async function handleRazorpayWebhook(rawBody, signatureHeader) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || env.razorpayWebhookSecret;
  if (!webhookSecret) {
    throw new AppError('Razorpay webhook secret not configured', {
      statusCode: 500,
      code: 'WEBHOOK_CONFIG_MISSING',
    });
  }

  const expectedSig = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  if (!timingSafeHexEqual(signatureHeader, expectedSig)) {
    throw new AppError('Invalid Razorpay webhook signature', {
      statusCode: 401,
      code: 'INVALID_WEBHOOK_SIGNATURE',
    });
  }

  const event = JSON.parse(rawBody);
  if (event.event !== 'payment.captured') {
    return { ignored: true, event: event.event };
  }

  const entity = event.payload?.payment?.entity;
  if (!entity?.id || !entity?.order_id) {
    throw new AppError('Malformed Razorpay payment entity', {
      statusCode: 400,
      code: 'MALFORMED_WEBHOOK',
    });
  }

  const existingCaptured = await Payment.findOne({ providerPaymentId: entity.id }).lean();
  if (existingCaptured) {
    return { deduplicated: true, paymentId: String(existingCaptured._id) };
  }

  const pending = await Payment.findOne({ providerOrderId: entity.order_id }).lean();
  if (!pending) {
    throw new AppError('No pending payment found for webhook order_id', {
      statusCode: 404,
      code: 'PAYMENT_ORDER_NOT_FOUND',
    });
  }

  return applyCapturedPayment({
    organizationId: pending.organizationId,
    invoiceId: pending.invoiceId,
    amount: round2(entity.amount / 100),
    method: 'RAZORPAY',
    providerOrderId: entity.order_id,
    providerPaymentId: entity.id,
    providerSignatureVerified: true,
    idempotencyKey: `rzp_wh_${entity.id}`,
  });
}

export async function listPayments(organizationId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { organizationId };
  if (query.invoiceId) filter.invoiceId = assertObjectId(query.invoiceId, 'invoiceId');
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    Payment.find(filter)
      .populate('invoiceId', 'invoiceNumber totalAmount balanceDue')
      .populate('customerId', 'companyName')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(page, limit, total) };
}

export async function detectOverdueInvoices(organizationId) {
  const now = new Date();
  const pastDue = await Invoice.find({
    organizationId,
    status: { $in: ['ISSUED', 'PARTIALLY_PAID'] },
    dueDate: { $lt: now },
    balanceDue: { $gt: 0 },
  });

  for (const inv of pastDue) {
    inv.status = 'OVERDUE';
    await inv.save();
    await createNotification({
      organizationId,
      recipientRoles: [ROLES.BUSINESS_OWNER, ROLES.FINANCE_MANAGER],
      type: 'OVERDUE_INVOICE',
      title: `Overdue invoice: ${inv.invoiceNumber}`,
      message: `Invoice ${inv.invoiceNumber} has overdue balance ${inv.balanceDue}.`,
      severity: 'WARNING',
      entityType: 'Invoice',
      entityId: inv._id,
    });
  }

  return Invoice.find({ organizationId, status: 'OVERDUE' })
    .populate('customerId', 'name companyName email')
    .sort({ dueDate: 1 })
    .lean();
}

export async function sendPaymentReminder(organizationId, invoiceId, customMessage, auth) {
  const id = assertObjectId(invoiceId, 'invoiceId');
  const invoice = await Invoice.findOne({ _id: id, organizationId })
    .populate('customerId', 'name companyName email')
    .lean();
  if (!invoice) throw new AppError('Invoice not found', { statusCode: 404, code: 'NOT_FOUND' });

  if (invoice.customerId?.email) {
    await sendEmail({
      to: invoice.customerId.email,
      subject: `Payment Reminder: Invoice ${invoice.invoiceNumber}`,
      text:
        customMessage ||
        `Dear ${invoice.customerId.name}, please remit balance ${invoice.balanceDue} for invoice ${invoice.invoiceNumber}.`,
    });
  }

  await Invoice.updateOne(
    { _id: invoice._id },
    { $set: { lastReminderSentAt: new Date() }, $inc: { reminderCount: 1 } },
  );

  await recordAudit({
    organizationId,
    actorUserId: auth?.userId || null,
    actorRole: auth?.role || 'SYSTEM',
    action: 'PAYMENT_REMINDER_SENT',
    entityType: 'Invoice',
    entityId: invoice._id,
  });

  return { sent: true, invoiceNumber: invoice.invoiceNumber };
}
