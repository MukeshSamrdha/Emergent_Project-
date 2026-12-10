import { Inventory } from '../models/Inventory.js';
import { InventoryTransaction } from '../models/InventoryTransaction.js';
import { Product } from '../models/Product.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';
import {
  assertObjectId,
  parsePagination,
  buildPaginationMeta,
  runInTransaction,
} from '../utils/dbHelpers.js';
import { createNotification } from './notificationService.js';

/**
 * Computes exact atomic delta and conditional MongoDB guard for every stock movement type.
 * Guarantees onHandQty >= 0, reservedQty >= 0, and reservedQty <= onHandQty under concurrency.
 */
function buildMovementSpec(type, quantity) {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new AppError('Movement quantity must be greater than zero', {
      statusCode: 400,
      code: 'INVALID_QUANTITY',
    });
  }

  switch (type) {
    case 'ADJUSTMENT_IN':
    case 'GOODS_RECEIPT':
    case 'RETURN_RESTOCK':
      return {
        onHandDelta: quantity,
        reservedDelta: 0,
        guard: {},
      };

    case 'ADJUSTMENT_OUT':
      return {
        onHandDelta: -quantity,
        reservedDelta: 0,
        guard: {
          $expr: { $gte: [{ $subtract: ['$onHandQty', '$reservedQty'] }, quantity] },
        },
      };

    case 'RESERVATION':
      return {
        onHandDelta: 0,
        reservedDelta: quantity,
        guard: {
          $expr: { $gte: [{ $subtract: ['$onHandQty', '$reservedQty'] }, quantity] },
        },
      };

    case 'RELEASE':
      return {
        onHandDelta: 0,
        reservedDelta: -quantity,
        guard: { reservedQty: { $gte: quantity } },
      };

    case 'DEDUCTION':
      return {
        onHandDelta: -quantity,
        reservedDelta: -quantity,
        guard: {
          onHandQty: { $gte: quantity },
          reservedQty: { $gte: quantity },
        },
      };

    default:
      throw new AppError(`Unsupported inventory movement type: ${type}`, {
        statusCode: 400,
        code: 'INVALID_MOVEMENT_TYPE',
      });
  }
}

/**
 * Single authoritative entry point for modifying inventory balances.
 * Every mutation creates an immutable InventoryTransaction inside the same transaction.
 */
export async function applyMovement({
  organizationId,
  productId,
  warehouseCode = 'MAIN',
  type,
  quantity,
  referenceType = 'MANUAL',
  referenceId = null,
  reason = '',
  performedBy = null,
  session = null,
}) {
  if (!session) {
    return runInTransaction((txSession) =>
      applyMovement({
        organizationId,
        productId,
        warehouseCode,
        type,
        quantity,
        referenceType,
        referenceId,
        reason,
        performedBy,
        session: txSession,
      }),
    );
  }

  const wh = warehouseCode.toUpperCase();
  const prodObjectId = assertObjectId(productId, 'productId');
  const product = await Product.findOne({ _id: prodObjectId, organizationId }).session(session).lean();
  if (!product) {
    throw new AppError('Product not found in organization', { statusCode: 404, code: 'NOT_FOUND' });
  }

  // Ensure inventory record exists for inbound adjustments/receipts
  let inv = await Inventory.findOne({
    organizationId,
    productId: prodObjectId,
    warehouseCode: wh,
  }).session(session);

  if (!inv) {
    [inv] = await Inventory.create(
      [{ organizationId, productId: prodObjectId, warehouseCode: wh, onHandQty: 0, reservedQty: 0 }],
      { session },
    );
  }

  const spec = buildMovementSpec(type, quantity);
  const query = {
    _id: inv._id,
    organizationId,
    ...spec.guard,
  };

  const updated = await Inventory.findOneAndUpdate(
    query,
    {
      $inc: {
        onHandQty: spec.onHandDelta,
        reservedQty: spec.reservedDelta,
      },
    },
    { new: true, session },
  );

  if (!updated) {
    const available = Math.max(0, inv.onHandQty - inv.reservedQty);
    throw new AppError(
      `Insufficient stock for SKU ${product.sku} (${type}). Available: ${available}, Reserved: ${inv.reservedQty}, Requested: ${quantity}`,
      { statusCode: 409, code: 'INSUFFICIENT_STOCK' },
    );
  }

  const onHandBefore = updated.onHandQty - spec.onHandDelta;
  const reservedBefore = updated.reservedQty - spec.reservedDelta;

  const [ledgerEntry] = await InventoryTransaction.create(
    [
      {
        organizationId,
        productId: prodObjectId,
        inventoryId: updated._id,
        warehouseCode: wh,
        type,
        quantityDelta: spec.onHandDelta,
        reservedDelta: spec.reservedDelta,
        onHandBefore,
        onHandAfter: updated.onHandQty,
        reservedBefore,
        reservedAfter: updated.reservedQty,
        referenceType,
        referenceId: referenceId ? String(referenceId) : null,
        reason,
        performedBy,
      },
    ],
    { session },
  );

  // Check low-stock threshold after stock decrease/reservation
  const availableAfter = updated.onHandQty - updated.reservedQty;
  const threshold = (product.reorderThreshold || 0) + (product.safetyStock || 0);
  const cooldownMs = 6 * 60 * 60 * 1000;
  const canAlert = !updated.lastAlertedAt || Date.now() - updated.lastAlertedAt.getTime() > cooldownMs;

  if (availableAfter <= threshold && (spec.onHandDelta < 0 || spec.reservedDelta > 0) && canAlert) {
    await Inventory.updateOne(
      { _id: updated._id },
      { $set: { lastAlertedAt: new Date() } },
      { session },
    );
    await createNotification({
      organizationId,
      recipientRoles: [ROLES.BUSINESS_OWNER, ROLES.INVENTORY_MANAGER, ROLES.PROCUREMENT_MANAGER],
      type: 'LOW_STOCK',
      title: `Low stock alert: ${product.name} (${product.sku})`,
      message: `Available stock (${availableAfter} ${product.unit}) is at or below threshold (${threshold}).`,
      severity: availableAfter === 0 ? 'CRITICAL' : 'WARNING',
      entityType: 'Product',
      entityId: product._id,
      session,
    });
  }

  return { inventory: updated.toObject(), transaction: ledgerEntry.toObject() };
}

export async function listInventory(organizationId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { organizationId };
  if (query.warehouseCode) filter.warehouseCode = query.warehouseCode.toUpperCase();

  const [rows, total] = await Promise.all([
    Inventory.find(filter)
      .populate('productId', 'name sku unit purchasePrice sellingPrice reorderThreshold safetyStock isActive')
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Inventory.countDocuments(filter),
  ]);

  const items = rows
    .map((r) => {
      const availableQty = Math.max(0, r.onHandQty - r.reservedQty);
      const threshold = (r.productId?.reorderThreshold || 0) + (r.productId?.safetyStock || 0);
      return {
        ...r,
        availableQty,
        isLowStock: availableQty <= threshold,
      };
    })
    .filter((r) => (query.lowStockOnly === 'true' ? r.isLowStock : true));

  return { items, meta: buildPaginationMeta(page, limit, total) };
}

export async function getLowStockProducts(organizationId) {
  const rows = await Inventory.find({ organizationId })
    .populate('productId', 'name sku unit purchasePrice sellingPrice reorderThreshold safetyStock preferredSupplierId isActive')
    .lean();

  return rows
    .filter((r) => r.productId && r.productId.isActive !== false)
    .map((r) => {
      const availableQty = Math.max(0, r.onHandQty - r.reservedQty);
      const targetLevel = (r.productId.reorderThreshold || 0) + (r.productId.safetyStock || 0);
      return {
        inventoryId: r._id,
        productId: r.productId._id,
        sku: r.productId.sku,
        name: r.productId.name,
        unit: r.productId.unit,
        warehouseCode: r.warehouseCode,
        onHandQty: r.onHandQty,
        reservedQty: r.reservedQty,
        availableQty,
        reorderThreshold: r.productId.reorderThreshold,
        safetyStock: r.productId.safetyStock,
        recommendedReorderQty: Math.max(0, targetLevel - availableQty),
      };
    })
    .filter((item) => item.availableQty <= item.reorderThreshold + item.safetyStock);
}

export async function getProductLedger(organizationId, productId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const prodId = assertObjectId(productId, 'productId');
  const filter = { organizationId, productId: prodId };

  const [items, total] = await Promise.all([
    InventoryTransaction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    InventoryTransaction.countDocuments(filter),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, total) };
}
