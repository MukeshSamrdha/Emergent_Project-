import { ROLES } from '../constants/roles.js';
import { Order } from '../models/Order.js';
import { OrderItem } from '../models/OrderItem.js';
import { Customer } from '../models/Customer.js';
import { Product } from '../models/Product.js';
import { Inventory } from '../models/Inventory.js';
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
import { applyMovement } from './inventoryService.js';
import { createNotification } from './notificationService.js';

export const ALLOWED_ORDER_TRANSITIONS = {
  DRAFT: ['SUBMITTED', 'CANCELLED'],
  SUBMITTED: ['VALIDATED', 'CANCELLED'],
  VALIDATED: ['APPROVED', 'CANCELLED'],
  APPROVED: ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['READY_FOR_DISPATCH', 'CANCELLED'],
  READY_FOR_DISPATCH: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['PARTIALLY_DELIVERED', 'DELIVERED'],
  PARTIALLY_DELIVERED: ['DELIVERED', 'RETURNED'],
  DELIVERED: ['RETURNED'],
  CANCELLED: [],
  RETURNED: [],
};

export async function listOrders(organizationId, query = {}, auth = null) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { organizationId };

  if (auth?.role === ROLES.RETAILER) {
    if (!auth.linkedCustomerId) {
      return { items: [], meta: buildPaginationMeta(page, limit, 0) };
    }
    filter.customerId = auth.linkedCustomerId;
  } else if (query.customerId) {
    filter.customerId = assertObjectId(query.customerId, 'customerId');
  }

  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    Order.find(filter)
      .populate('customerId', 'name companyName email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Order.countDocuments(filter),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, total) };
}

export async function getOrderById(organizationId, orderId, auth = null) {
  const id = assertObjectId(orderId, 'orderId');
  const filter = { _id: id, organizationId };
  if (auth?.role === ROLES.RETAILER) {
    filter.customerId = auth.linkedCustomerId;
  }

  const order = await Order.findOne(filter)
    .populate('customerId', 'name companyName email creditLimit outstandingBalance')
    .lean();
  if (!order) throw new AppError('Order not found', { statusCode: 404, code: 'NOT_FOUND' });

  const items = await OrderItem.find({ organizationId, orderId: order._id }).lean();
  return { ...order, items };
}

export async function createOrder(organizationId, payload, auth, idempotencyKey = null) {
  const effectiveCustomerId =
    auth.role === ROLES.RETAILER ? auth.linkedCustomerId : payload.customerId;
  if (!effectiveCustomerId) {
    throw new AppError('Customer ID is required to create an order', {
      statusCode: 400,
      code: 'CUSTOMER_REQUIRED',
    });
  }

  if (idempotencyKey) {
    const existing = await Order.findOne({ organizationId, idempotencyKey }).lean();
    if (existing) {
      const existingItems = await OrderItem.find({ organizationId, orderId: existing._id }).lean();
      return { order: { ...existing, items: existingItems }, idempotentReplay: true };
    }
  }

  const custId = assertObjectId(effectiveCustomerId, 'customerId');
  const customer = await Customer.findOne({ _id: custId, organizationId }).lean();
  if (!customer || customer.status === 'INACTIVE') {
    throw new AppError('Active customer not found', { statusCode: 404, code: 'CUSTOMER_NOT_FOUND' });
  }

  const productIds = payload.items.map((item) => assertObjectId(item.productId, 'productId'));
  const products = await Product.find({
    _id: { $in: productIds },
    organizationId,
    isActive: true,
  }).lean();
  const productMap = new Map(products.map((p) => [String(p._id), p]));

  let subtotal = 0;
  let totalTax = 0;
  const computedLines = payload.items.map((line) => {
    const prod = productMap.get(String(line.productId));
    if (!prod) {
      throw new AppError(`Active product not found: ${line.productId}`, {
        statusCode: 404,
        code: 'PRODUCT_NOT_FOUND',
      });
    }

    const unitPrice = prod.sellingPrice;
    const gross = round2(unitPrice * line.quantity);
    const discountType = line.discountType || 'NONE';
    const discountValue = line.discountValue || 0;
    const lineDiscount =
      discountType === 'PERCENT'
        ? round2(gross * (Math.min(100, discountValue) / 100))
        : discountType === 'FIXED'
          ? Math.min(gross, round2(discountValue))
          : 0;
    const taxable = Math.max(0, round2(gross - lineDiscount));
    const taxAmount = round2(taxable * ((prod.taxRate || 0) / 100));
    const lineTotal = round2(taxable + taxAmount);

    subtotal = round2(subtotal + taxable);
    totalTax = round2(totalTax + taxAmount);

    return {
      productId: prod._id,
      sku: prod.sku,
      productName: prod.name,
      orderedQty: line.quantity,
      unitPrice,
      discountType,
      discountValue,
      taxRate: prod.taxRate || 0,
      taxAmount,
      lineTotal,
    };
  });

  const orderDiscount = Math.min(subtotal, round2(payload.discountAmount || 0));
  const shippingFee = round2(payload.shippingFee || 0);
  const totalAmount = Math.max(0, round2(subtotal - orderDiscount + totalTax + shippingFee));
  const initialStatus = payload.submitImmediately ? 'SUBMITTED' : 'DRAFT';

  const created = await runInTransaction(async (session) => {
    const orderNumber = await getNextSequenceNumber(organizationId, 'ORDER', session);

    const [order] = await Order.create(
      [
        {
          organizationId,
          orderNumber,
          customerId: customer._id,
          status: initialStatus,
          source: payload.source || (auth.role === ROLES.RETAILER ? 'RETAILER_PORTAL' : 'WEB'),
          rawPromptText: payload.rawPromptText || '',
          warehouseCode: (payload.warehouseCode || 'MAIN').toUpperCase(),
          subtotal,
          discountAmount: orderDiscount,
          taxAmount: totalTax,
          shippingFee,
          totalAmount,
          shippingAddress: payload.shippingAddress || customer.shippingAddress || '',
          notes: payload.notes || '',
          idempotencyKey: idempotencyKey || undefined,
          statusHistory: [
            {
              status: initialStatus,
              changedBy: auth.userId,
              reason: 'Order created',
            },
          ],
          createdBy: auth.userId,
        },
      ],
      { session },
    );

    const itemsToInsert = computedLines.map((line) => ({
      ...line,
      organizationId,
      orderId: order._id,
    }));
    const insertedItems = await OrderItem.insertMany(itemsToInsert, { session });

    if (initialStatus === 'SUBMITTED') {
      await createNotification({
        organizationId,
        recipientRoles: [ROLES.BUSINESS_OWNER, ROLES.SALES_EMPLOYEE, ROLES.INVENTORY_MANAGER],
        type: 'NEW_ORDER',
        title: `New order submitted: ${order.orderNumber}`,
        message: `${customer.companyName} submitted order ${order.orderNumber} (${totalAmount}).`,
        entityType: 'Order',
        entityId: order._id,
        session,
      });
    }

    await recordAudit({
      organizationId,
      actorUserId: auth.userId,
      actorRole: auth.role,
      action: 'ORDER_CREATED',
      entityType: 'Order',
      entityId: order._id,
      afterState: { orderNumber: order.orderNumber, status: initialStatus, totalAmount },
      session,
    });

    return {
      ...order.toObject(),
      items: insertedItems.map((i) => i.toObject()),
    };
  });

  return { order: created, idempotentReplay: false };
}

export async function transitionOrderStatus(
  organizationId,
  orderId,
  { targetStatus, reason = '', allowCreditOverride = false },
  auth,
) {
  const id = assertObjectId(orderId, 'orderId');

  return runInTransaction(async (session) => {
    const order = await Order.findOne({ _id: id, organizationId }).session(session);
    if (!order) throw new AppError('Order not found', { statusCode: 404, code: 'NOT_FOUND' });

    const allowedNext = ALLOWED_ORDER_TRANSITIONS[order.status] || [];
    if (!allowedNext.includes(targetStatus)) {
      throw new AppError(
        `Invalid order state transition from ${order.status} to ${targetStatus}`,
        { statusCode: 422, code: 'INVALID_STATE_TRANSITION' },
      );
    }

    const items = await OrderItem.find({ organizationId, orderId: order._id }).session(session);
    const prevStatus = order.status;

    // Validate stock availability before VALIDATED
    if (targetStatus === 'VALIDATED') {
      const invRows = await Inventory.find({
        organizationId,
        warehouseCode: order.warehouseCode,
        productId: { $in: items.map((i) => i.productId) },
      })
        .session(session)
        .lean();
      const invMap = new Map(invRows.map((r) => [String(r.productId), r]));
      const shortages = [];

      for (const item of items) {
        const inv = invMap.get(String(item.productId));
        const available = inv ? Math.max(0, inv.onHandQty - inv.reservedQty) : 0;
        if (available < item.orderedQty) {
          shortages.push({
            productId: String(item.productId),
            sku: item.sku,
            requested: item.orderedQty,
            available,
            shortfall: item.orderedQty - available,
          });
        }
      }
      if (shortages.length > 0) {
        throw new AppError('Insufficient stock to validate order', {
          statusCode: 409,
          code: 'INSUFFICIENT_STOCK',
          details: shortages,
        });
      }
    }

    // Reserve stock & verify credit limit on APPROVED
    if (targetStatus === 'APPROVED') {
      const customer = await Customer.findOne({ _id: order.customerId, organizationId })
        .session(session)
        .lean();
      if (customer.status === 'CREDIT_HOLD') {
        throw new AppError('Customer is on credit hold', {
          statusCode: 422,
          code: 'CUSTOMER_CREDIT_HOLD',
        });
      }
      const projectedBalance = round2((customer.outstandingBalance || 0) + order.totalAmount);
      const canOverride =
        allowCreditOverride &&
        [ROLES.BUSINESS_OWNER, ROLES.BUSINESS_ADMIN, ROLES.FINANCE_MANAGER].includes(auth.role);
      if (customer.creditLimit > 0 && projectedBalance > customer.creditLimit && !canOverride) {
        throw new AppError(
          `Order exceeds customer credit limit (${customer.creditLimit}). Projected balance: ${projectedBalance}`,
          { statusCode: 422, code: 'CREDIT_LIMIT_EXCEEDED' },
        );
      }

      for (const item of items) {
        await applyMovement({
          organizationId,
          productId: item.productId,
          warehouseCode: order.warehouseCode,
          type: 'RESERVATION',
          quantity: item.orderedQty,
          referenceType: 'ORDER',
          referenceId: order._id,
          reason: `Reserved for ${order.orderNumber}`,
          performedBy: auth.userId,
          session,
        });
        item.reservedQty = item.orderedQty;
        await item.save({ session });
      }
      order.approvedBy = auth.userId;
      order.approvedAt = new Date();
    }

    // Release any reserved stock on CANCELLED
    if (targetStatus === 'CANCELLED') {
      for (const item of items) {
        if (item.reservedQty > 0) {
          await applyMovement({
            organizationId,
            productId: item.productId,
            warehouseCode: order.warehouseCode,
            type: 'RELEASE',
            quantity: item.reservedQty,
            referenceType: 'ORDER',
            referenceId: order._id,
            reason: `Released on cancellation of ${order.orderNumber}`,
            performedBy: auth.userId,
            session,
          });
          item.reservedQty = 0;
          await item.save({ session });
        }
      }
    }

    // Direct SHIPPED transition (if not already deducted via shipment)
    if (targetStatus === 'SHIPPED') {
      for (const item of items) {
        if (item.reservedQty > 0) {
          const qtyToDeduct = item.reservedQty;
          await applyMovement({
            organizationId,
            productId: item.productId,
            warehouseCode: order.warehouseCode,
            type: 'DEDUCTION',
            quantity: qtyToDeduct,
            referenceType: 'ORDER',
            referenceId: order._id,
            reason: `Fulfilled for ${order.orderNumber}`,
            performedBy: auth.userId,
            session,
          });
          item.reservedQty = 0;
          item.fulfilledQty += qtyToDeduct;
          await item.save({ session });
        }
      }
    }

    // Restock fulfilled items on RETURNED
    if (targetStatus === 'RETURNED') {
      for (const item of items) {
        if (item.fulfilledQty > 0) {
          await applyMovement({
            organizationId,
            productId: item.productId,
            warehouseCode: order.warehouseCode,
            type: 'RETURN_RESTOCK',
            quantity: item.fulfilledQty,
            referenceType: 'RETURN',
            referenceId: order._id,
            reason: `Returned from ${order.orderNumber}`,
            performedBy: auth.userId,
            session,
          });
        }
      }
    }

    order.status = targetStatus;
    order.statusHistory.push({
      status: targetStatus,
      changedBy: auth.userId,
      reason: reason || `Transitioned to ${targetStatus}`,
    });
    await order.save({ session });

    await recordAudit({
      organizationId,
      actorUserId: auth.userId,
      actorRole: auth.role,
      action: 'ORDER_STATUS_CHANGED',
      entityType: 'Order',
      entityId: order._id,
      beforeState: { status: prevStatus },
      afterState: { status: targetStatus },
      metadata: { reason },
      session,
    });

    return {
      ...order.toObject(),
      items: items.map((i) => i.toObject()),
    };
  });
}
