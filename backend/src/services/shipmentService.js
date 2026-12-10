import { ROLES } from '../constants/roles.js';
import { Shipment } from '../models/Shipment.js';
import { Order } from '../models/Order.js';
import { OrderItem } from '../models/OrderItem.js';
import { getNextSequenceNumber } from '../models/Counter.js';
import { AppError } from '../utils/AppError.js';
import {
  assertObjectId,
  buildPaginationMeta,
  parsePagination,
  runInTransaction,
} from '../utils/dbHelpers.js';
import { applyMovement } from './inventoryService.js';
import { recordAudit } from './auditService.js';
import { createNotification } from './notificationService.js';

export async function listShipments(organizationId, query = {}, auth = null) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { organizationId };
  if (auth?.role === ROLES.RETAILER) {
    if (!auth.linkedCustomerId) return { items: [], meta: buildPaginationMeta(page, limit, 0) };
    filter.customerId = auth.linkedCustomerId;
  }
  if (query.status) filter.status = query.status;
  if (query.orderId) filter.orderId = assertObjectId(query.orderId, 'orderId');

  const [items, total] = await Promise.all([
    Shipment.find(filter)
      .populate('orderId', 'orderNumber status')
      .populate('customerId', 'name companyName')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Shipment.countDocuments(filter),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, total) };
}

export async function createShipment(organizationId, payload, auth) {
  const orderId = assertObjectId(payload.orderId, 'orderId');

  return runInTransaction(async (session) => {
    const order = await Order.findOne({ _id: orderId, organizationId }).session(session);
    if (!order) throw new AppError('Order not found', { statusCode: 404, code: 'NOT_FOUND' });

    if (!['APPROVED', 'PROCESSING', 'READY_FOR_DISPATCH'].includes(order.status)) {
      throw new AppError(`Order in status ${order.status} cannot be dispatched`, {
        statusCode: 422,
        code: 'ORDER_NOT_DISPATCHABLE',
      });
    }

    const orderItems = await OrderItem.find({ organizationId, orderId: order._id }).session(session);
    const orderItemMap = new Map(orderItems.map((i) => [String(i._id), i]));

    const shipmentItems = payload.items?.length
      ? payload.items.map((reqItem) => {
          const oi = orderItemMap.get(String(reqItem.orderItemId));
          if (!oi) {
            throw new AppError(`OrderItem not found: ${reqItem.orderItemId}`, {
              statusCode: 404,
              code: 'NOT_FOUND',
            });
          }
          const remaining = oi.orderedQty - oi.fulfilledQty;
          if (reqItem.quantity > remaining) {
            throw new AppError(`Dispatch qty exceeds remaining qty for ${oi.sku}`, {
              statusCode: 400,
              code: 'INVALID_QUANTITY',
            });
          }
          return { orderItemId: oi._id, productId: oi.productId, sku: oi.sku, quantity: reqItem.quantity };
        })
      : orderItems
          .filter((oi) => oi.orderedQty > oi.fulfilledQty)
          .map((oi) => ({
            orderItemId: oi._id,
            productId: oi.productId,
            sku: oi.sku,
            quantity: oi.orderedQty - oi.fulfilledQty,
          }));

    if (shipmentItems.length === 0) {
      throw new AppError('All order items are already fulfilled', {
        statusCode: 422,
        code: 'NOTHING_TO_DISPATCH',
      });
    }

    const shipmentNumber = await getNextSequenceNumber(organizationId, 'SHIPMENT', session);
    const initialStatus = payload.dispatchImmediately ? 'DISPATCHED' : 'PENDING_DISPATCH';

    if (payload.dispatchImmediately) {
      for (const sItem of shipmentItems) {
        await applyMovement({
          organizationId,
          productId: sItem.productId,
          warehouseCode: order.warehouseCode,
          type: 'DEDUCTION',
          quantity: sItem.quantity,
          referenceType: 'ORDER',
          referenceId: order._id,
          reason: `Dispatched via ${shipmentNumber}`,
          performedBy: auth.userId,
          session,
        });
        const oi = orderItemMap.get(String(sItem.orderItemId));
        oi.reservedQty = Math.max(0, oi.reservedQty - sItem.quantity);
        oi.fulfilledQty += sItem.quantity;
        await oi.save({ session });
      }
      order.status = 'SHIPPED';
      order.statusHistory.push({
        status: 'SHIPPED',
        changedBy: auth.userId,
        reason: `Dispatched via ${shipmentNumber}`,
      });
      await order.save({ session });
    } else if (order.status !== 'READY_FOR_DISPATCH') {
      order.status = 'READY_FOR_DISPATCH';
      order.statusHistory.push({
        status: 'READY_FOR_DISPATCH',
        changedBy: auth.userId,
        reason: `Shipment ${shipmentNumber} staged`,
      });
      await order.save({ session });
    }

    const [shipment] = await Shipment.create(
      [
        {
          organizationId,
          shipmentNumber,
          orderId: order._id,
          customerId: order.customerId,
          warehouseCode: order.warehouseCode,
          carrierName: payload.carrierName || 'StockPilot Fleet',
          driverName: payload.driverName || '',
          driverPhone: payload.driverPhone || '',
          vehicleNumber: payload.vehicleNumber || '',
          trackingNumber: payload.trackingNumber || shipmentNumber,
          status: initialStatus,
          items: shipmentItems,
          dispatchedAt: payload.dispatchImmediately ? new Date() : null,
          estimatedDeliveryAt: payload.estimatedDeliveryAt ? new Date(payload.estimatedDeliveryAt) : null,
          createdBy: auth.userId,
        },
      ],
      { session },
    );

    await recordAudit({
      organizationId,
      actorUserId: auth.userId,
      actorRole: auth.role,
      action: 'SHIPMENT_CREATED',
      entityType: 'Shipment',
      entityId: shipment._id,
      afterState: { shipmentNumber, status: initialStatus },
      session,
    });

    return shipment.toObject();
  });
}

export async function updateShipmentStatus(
  organizationId,
  shipmentId,
  { status, failureReason = '' },
  auth,
) {
  const id = assertObjectId(shipmentId, 'shipmentId');

  return runInTransaction(async (session) => {
    const shipment = await Shipment.findOne({ _id: id, organizationId }).session(session);
    if (!shipment) throw new AppError('Shipment not found', { statusCode: 404, code: 'NOT_FOUND' });

    const order = await Order.findOne({ _id: shipment.orderId, organizationId }).session(session);
    const orderItems = await OrderItem.find({ organizationId, orderId: order._id }).session(session);
    const oiMap = new Map(orderItems.map((i) => [String(i._id), i]));

    if (status === 'DISPATCHED' && shipment.status === 'PENDING_DISPATCH') {
      for (const sItem of shipment.items) {
        await applyMovement({
          organizationId,
          productId: sItem.productId,
          warehouseCode: shipment.warehouseCode,
          type: 'DEDUCTION',
          quantity: sItem.quantity,
          referenceType: 'ORDER',
          referenceId: order._id,
          reason: `Dispatched via ${shipment.shipmentNumber}`,
          performedBy: auth.userId,
          session,
        });
        const oi = oiMap.get(String(sItem.orderItemId));
        if (oi) {
          oi.reservedQty = Math.max(0, oi.reservedQty - sItem.quantity);
          oi.fulfilledQty += sItem.quantity;
          await oi.save({ session });
        }
      }
      shipment.dispatchedAt = new Date();
      order.status = 'SHIPPED';
      order.statusHistory.push({
        status: 'SHIPPED',
        changedBy: auth.userId,
        reason: `Dispatched via ${shipment.shipmentNumber}`,
      });
      await order.save({ session });
    }

    if (status === 'DELIVERED') {
      shipment.deliveredAt = new Date();
      const allFulfilled = orderItems.every((i) => i.fulfilledQty >= i.orderedQty);
      const nextOrderStatus = allFulfilled ? 'DELIVERED' : 'PARTIALLY_DELIVERED';
      order.status = nextOrderStatus;
      order.statusHistory.push({
        status: nextOrderStatus,
        changedBy: auth.userId,
        reason: `Delivered via ${shipment.shipmentNumber}`,
      });
      await order.save({ session });
    }

    if (status === 'FAILED_DELIVERY') {
      shipment.failureReason = failureReason || 'Delivery attempt failed';
    }

    shipment.status = status;
    await shipment.save({ session });

    await createNotification({
      organizationId,
      recipientRoles: [ROLES.BUSINESS_OWNER, ROLES.SALES_EMPLOYEE, ROLES.WAREHOUSE_EMPLOYEE],
      type: 'SHIPMENT_UPDATE',
      title: `Shipment ${shipment.shipmentNumber}: ${status}`,
      message: `Order ${order.orderNumber} shipment updated to ${status}.`,
      entityType: 'Shipment',
      entityId: shipment._id,
      session,
    });

    return shipment.toObject();
  });
}
