import { ROLES } from '../constants/roles.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { PurchaseOrderItem } from '../models/PurchaseOrderItem.js';
import { Product } from '../models/Product.js';
import { Supplier } from '../models/Supplier.js';
import { SupplierProduct } from '../models/SupplierProduct.js';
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
import { applyMovement, getLowStockProducts } from './inventoryService.js';
import { compareSuppliersForProduct } from './supplierService.js';
import { createNotification } from './notificationService.js';

export async function listPurchaseOrders(organizationId, query = {}, auth = null) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { organizationId };

  if (auth?.role === ROLES.SUPPLIER) {
    if (!auth.linkedSupplierId) return { items: [], meta: buildPaginationMeta(page, limit, 0) };
    filter.supplierId = auth.linkedSupplierId;
  } else if (query.supplierId) {
    filter.supplierId = assertObjectId(query.supplierId, 'supplierId');
  }

  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    PurchaseOrder.find(filter)
      .populate('supplierId', 'name companyName email reliabilityScore')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    PurchaseOrder.countDocuments(filter),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, total) };
}

export async function getPurchaseOrderById(organizationId, poId, auth = null) {
  const id = assertObjectId(poId, 'purchaseOrderId');
  const filter = { _id: id, organizationId };
  if (auth?.role === ROLES.SUPPLIER) {
    filter.supplierId = auth.linkedSupplierId;
  }

  const po = await PurchaseOrder.findOne(filter)
    .populate('supplierId', 'name companyName email phone reliabilityScore')
    .lean();
  if (!po) throw new AppError('Purchase order not found', { statusCode: 404, code: 'NOT_FOUND' });

  const items = await PurchaseOrderItem.find({ organizationId, purchaseOrderId: po._id }).lean();
  return { ...po, items };
}

export async function createPurchaseOrder(organizationId, payload, auth) {
  const supplierId = assertObjectId(payload.supplierId, 'supplierId');
  const supplier = await Supplier.findOne({ _id: supplierId, organizationId, status: 'ACTIVE' }).lean();
  if (!supplier) {
    throw new AppError('Active supplier not found', { statusCode: 404, code: 'SUPPLIER_NOT_FOUND' });
  }

  const productIds = payload.items.map((i) => assertObjectId(i.productId, 'productId'));
  const [products, supplierMappings] = await Promise.all([
    Product.find({ _id: { $in: productIds }, organizationId }).lean(),
    SupplierProduct.find({ organizationId, supplierId, productId: { $in: productIds } }).lean(),
  ]);

  const productMap = new Map(products.map((p) => [String(p._id), p]));
  const mappingMap = new Map(supplierMappings.map((m) => [String(m.productId), m]));

  let subtotal = 0;
  let totalTax = 0;
  let maxLeadTime = supplier.averageLeadTimeDays || 5;

  const lines = payload.items.map((line) => {
    const prod = productMap.get(String(line.productId));
    if (!prod) {
      throw new AppError(`Product not found: ${line.productId}`, { statusCode: 404, code: 'NOT_FOUND' });
    }
    const mapping = mappingMap.get(String(line.productId));
    const unitCost = line.unitCost ?? mapping?.unitCost ?? prod.purchasePrice;
    if (mapping?.leadTimeDays && mapping.leadTimeDays > maxLeadTime) {
      maxLeadTime = mapping.leadTimeDays;
    }

    const lineSubtotal = round2(unitCost * line.quantity);
    const taxRate = prod.taxRate || 0;
    const taxAmount = round2(lineSubtotal * (taxRate / 100));
    const lineTotal = round2(lineSubtotal + taxAmount);

    subtotal = round2(subtotal + lineSubtotal);
    totalTax = round2(totalTax + taxAmount);

    return {
      productId: prod._id,
      sku: prod.sku,
      productName: prod.name,
      orderedQty: line.quantity,
      unitCost,
      taxRate,
      taxAmount,
      lineTotal,
    };
  });

  const totalAmount = round2(subtotal + totalTax);
  const expectedDeliveryDate = payload.expectedDeliveryDate
    ? new Date(payload.expectedDeliveryDate)
    : new Date(Date.now() + maxLeadTime * 24 * 60 * 60 * 1000);

  return runInTransaction(async (session) => {
    const poNumber = await getNextSequenceNumber(organizationId, 'PO', session);
    const [po] = await PurchaseOrder.create(
      [
        {
          organizationId,
          poNumber,
          supplierId: supplier._id,
          warehouseCode: (payload.warehouseCode || 'MAIN').toUpperCase(),
          status: 'DRAFT',
          subtotal,
          taxAmount: totalTax,
          totalAmount,
          expectedDeliveryDate,
          notes: payload.notes || '',
          recommendationReason: payload.recommendationReason || '',
          generatedByAgentExecutionId: payload.generatedByAgentExecutionId || null,
          createdBy: auth.userId,
        },
      ],
      { session },
    );

    const insertedItems = await PurchaseOrderItem.insertMany(
      lines.map((l) => ({ ...l, organizationId, purchaseOrderId: po._id })),
      { session },
    );

    await recordAudit({
      organizationId,
      actorUserId: auth.userId,
      actorRole: auth.role,
      action: 'PO_CREATED',
      entityType: 'PurchaseOrder',
      entityId: po._id,
      afterState: { poNumber: po.poNumber, status: 'DRAFT', totalAmount },
      session,
    });

    return { ...po.toObject(), items: insertedItems.map((i) => i.toObject()) };
  });
}

export async function submitPurchaseOrder(organizationId, poId, auth) {
  const id = assertObjectId(poId, 'purchaseOrderId');
  const po = await PurchaseOrder.findOne({ _id: id, organizationId });
  if (!po) throw new AppError('Purchase order not found', { statusCode: 404, code: 'NOT_FOUND' });
  if (po.status !== 'DRAFT') {
    throw new AppError(`Cannot submit PO in status ${po.status}`, {
      statusCode: 422,
      code: 'INVALID_STATE_TRANSITION',
    });
  }
  po.status = 'PENDING_APPROVAL';
  await po.save();

  await createNotification({
    organizationId,
    recipientRoles: [ROLES.BUSINESS_OWNER, ROLES.BUSINESS_ADMIN],
    type: 'PO_APPROVAL',
    title: `Purchase order pending approval: ${po.poNumber}`,
    message: `PO ${po.poNumber} (total ${po.totalAmount}) requires approval.`,
    entityType: 'PurchaseOrder',
    entityId: po._id,
  });

  return po.toObject();
}

export async function approvePurchaseOrder(organizationId, poId, auth) {
  const id = assertObjectId(poId, 'purchaseOrderId');
  const po = await PurchaseOrder.findOne({ _id: id, organizationId });
  if (!po) throw new AppError('Purchase order not found', { statusCode: 404, code: 'NOT_FOUND' });
  if (!['DRAFT', 'PENDING_APPROVAL'].includes(po.status)) {
    throw new AppError(`Cannot approve PO in status ${po.status}`, {
      statusCode: 422,
      code: 'INVALID_STATE_TRANSITION',
    });
  }
  po.status = 'APPROVED';
  po.approvedBy = auth.userId;
  po.approvedAt = new Date();
  await po.save();

  await recordAudit({
    organizationId,
    actorUserId: auth.userId,
    actorRole: auth.role,
    action: 'PO_APPROVED',
    entityType: 'PurchaseOrder',
    entityId: po._id,
    afterState: { status: 'APPROVED' },
  });

  return po.toObject();
}

export async function rejectPurchaseOrder(organizationId, poId, reason, auth) {
  const id = assertObjectId(poId, 'purchaseOrderId');
  const po = await PurchaseOrder.findOne({ _id: id, organizationId });
  if (!po) throw new AppError('Purchase order not found', { statusCode: 404, code: 'NOT_FOUND' });
  if (!['DRAFT', 'PENDING_APPROVAL'].includes(po.status)) {
    throw new AppError(`Cannot reject PO in status ${po.status}`, {
      statusCode: 422,
      code: 'INVALID_STATE_TRANSITION',
    });
  }
  po.status = 'REJECTED';
  po.rejectionReason = reason || 'Rejected by approver';
  await po.save();

  await recordAudit({
    organizationId,
    actorUserId: auth.userId,
    actorRole: auth.role,
    action: 'PO_REJECTED',
    entityType: 'PurchaseOrder',
    entityId: po._id,
    afterState: { status: 'REJECTED', reason: po.rejectionReason },
  });

  return po.toObject();
}

export async function confirmPurchaseOrder(organizationId, poId, { expectedDeliveryDate }, auth) {
  const id = assertObjectId(poId, 'purchaseOrderId');
  const filter = { _id: id, organizationId };
  if (auth.role === ROLES.SUPPLIER) filter.supplierId = auth.linkedSupplierId;

  const po = await PurchaseOrder.findOne(filter);
  if (!po) throw new AppError('Purchase order not found', { statusCode: 404, code: 'NOT_FOUND' });
  if (!['APPROVED', 'ORDERED'].includes(po.status)) {
    throw new AppError(`Cannot confirm PO in status ${po.status}`, {
      statusCode: 422,
      code: 'INVALID_STATE_TRANSITION',
    });
  }
  po.status = 'CONFIRMED';
  if (expectedDeliveryDate) po.expectedDeliveryDate = new Date(expectedDeliveryDate);
  await po.save();
  return po.toObject();
}

/**
 * Full or partial goods receipt. Updates PO items, writes GOODS_RECEIPT entries
 * into InventoryTransactions atomically, and updates Supplier reliability score.
 */
export async function receivePurchaseOrderGoods(organizationId, poId, itemsReceived, auth) {
  const id = assertObjectId(poId, 'purchaseOrderId');

  return runInTransaction(async (session) => {
    const po = await PurchaseOrder.findOne({ _id: id, organizationId }).session(session);
    if (!po) throw new AppError('Purchase order not found', { statusCode: 404, code: 'NOT_FOUND' });

    if (!['APPROVED', 'ORDERED', 'CONFIRMED', 'PARTIALLY_RECEIVED'].includes(po.status)) {
      throw new AppError(`Cannot receive goods for PO in status ${po.status}`, {
        statusCode: 422,
        code: 'INVALID_STATE_TRANSITION',
      });
    }

    const poItems = await PurchaseOrderItem.find({ organizationId, purchaseOrderId: po._id }).session(
      session,
    );
    const poItemMap = new Map(poItems.map((i) => [String(i.productId), i]));

    for (const entry of itemsReceived) {
      const poItem = poItemMap.get(String(entry.productId));
      if (!poItem) {
        throw new AppError(`Product ${entry.productId} is not part of this PO`, {
          statusCode: 400,
          code: 'INVALID_PO_ITEM',
        });
      }
      const remaining = poItem.orderedQty - poItem.receivedQty;
      if (entry.quantity > remaining) {
        throw new AppError(
          `Received quantity (${entry.quantity}) exceeds remaining ordered quantity (${remaining}) for ${poItem.sku}`,
          { statusCode: 400, code: 'OVER_RECEIPT_FORBIDDEN' },
        );
      }

      poItem.receivedQty += entry.quantity;
      await poItem.save({ session });

      await applyMovement({
        organizationId,
        productId: poItem.productId,
        warehouseCode: po.warehouseCode,
        type: 'GOODS_RECEIPT',
        quantity: entry.quantity,
        referenceType: 'PURCHASE_ORDER',
        referenceId: po._id,
        reason: `Goods receipt against ${po.poNumber}`,
        performedBy: auth.userId,
        session,
      });
    }

    const allReceived = poItems.every((i) => i.receivedQty >= i.orderedQty);
    po.status = allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
    if (allReceived) {
      po.actualDeliveryDate = new Date();
      const supplier = await Supplier.findOne({ _id: po.supplierId, organizationId }).session(session);
      if (supplier) {
        const isOnTime = !po.expectedDeliveryDate || po.actualDeliveryDate <= po.expectedDeliveryDate;
        supplier.totalOrdersCount += 1;
        if (isOnTime) supplier.onTimeOrdersCount += 1;
        supplier.reliabilityScore = round2(
          (supplier.onTimeOrdersCount / supplier.totalOrdersCount) * 100,
        );
        await supplier.save({ session });
      }
    }
    await po.save({ session });

    await recordAudit({
      organizationId,
      actorUserId: auth.userId,
      actorRole: auth.role,
      action: 'PO_GOODS_RECEIVED',
      entityType: 'PurchaseOrder',
      entityId: po._id,
      afterState: { status: po.status, itemsReceived },
      session,
    });

    return {
      ...po.toObject(),
      items: poItems.map((i) => i.toObject()),
    };
  });
}

export async function getReplenishmentRecommendations(organizationId) {
  const lowStockItems = await getLowStockProducts(organizationId);
  const openPos = await PurchaseOrder.find({
    organizationId,
    status: { $in: ['APPROVED', 'ORDERED', 'CONFIRMED', 'PARTIALLY_RECEIVED'] },
  })
    .select('_id')
    .lean();
  const openPoIds = openPos.map((p) => p._id);

  const openPoItems = openPoIds.length
    ? await PurchaseOrderItem.find({ organizationId, purchaseOrderId: { $in: openPoIds } }).lean()
    : [];

  const incomingMap = new Map();
  for (const item of openPoItems) {
    const key = String(item.productId);
    const pending = Math.max(0, item.orderedQty - item.receivedQty);
    incomingMap.set(key, (incomingMap.get(key) || 0) + pending);
  }

  const recommendations = [];
  for (const item of lowStockItems) {
    const incomingQty = incomingMap.get(String(item.productId)) || 0;
    const targetLevel = (item.reorderThreshold || 0) + (item.safetyStock || 0);
    const netShortfall = Math.max(0, targetLevel - (item.availableQty + incomingQty));
    if (netShortfall <= 0) continue;

    const comparison = await compareSuppliersForProduct(organizationId, item.productId, netShortfall);
    recommendations.push({
      ...item,
      incomingPoQty: incomingQty,
      recommendedOrderQty: netShortfall,
      topSupplier: comparison.suppliers[0] || null,
      supplierOptions: comparison.suppliers,
    });
  }

  return recommendations;
}
