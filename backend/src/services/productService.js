import { Category } from '../models/Category.js';
import { Product } from '../models/Product.js';
import { Inventory } from '../models/Inventory.js';
import { AppError } from '../utils/AppError.js';
import {
  assertObjectId,
  parsePagination,
  buildPaginationMeta,
  runInTransaction,
} from '../utils/dbHelpers.js';
import { recordAudit } from './auditService.js';
import { applyMovement } from './inventoryService.js';

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export async function listCategories(organizationId) {
  return Category.find({ organizationId, isActive: true }).sort({ name: 1 }).lean();
}

export async function createCategory(organizationId, payload, auth) {
  const slug = slugify(payload.name);
  const existing = await Category.findOne({ organizationId, slug }).lean();
  if (existing) {
    throw new AppError('Category with this name already exists', {
      statusCode: 409,
      code: 'DUPLICATE_CATEGORY',
    });
  }
  const category = await Category.create({
    organizationId,
    name: payload.name,
    slug,
    description: payload.description || '',
  });
  await recordAudit({
    organizationId,
    actorUserId: auth.userId,
    actorRole: auth.role,
    action: 'CATEGORY_CREATED',
    entityType: 'Category',
    entityId: category._id,
    afterState: { name: category.name },
  });
  return category.toObject();
}

export async function updateCategory(organizationId, categoryId, payload) {
  const id = assertObjectId(categoryId, 'categoryId');
  const updates = {};
  if (payload.name !== undefined) {
    updates.name = payload.name;
    updates.slug = slugify(payload.name);
  }
  if (payload.description !== undefined) updates.description = payload.description;
  if (payload.isActive !== undefined) updates.isActive = payload.isActive;

  const updated = await Category.findOneAndUpdate(
    { _id: id, organizationId },
    { $set: updates },
    { new: true },
  ).lean();
  if (!updated) throw new AppError('Category not found', { statusCode: 404, code: 'NOT_FOUND' });
  return updated;
}

export async function listProducts(organizationId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { organizationId };
  if (query.isActive !== undefined) filter.isActive = query.isActive === 'true';
  if (query.categoryId) filter.categoryId = assertObjectId(query.categoryId, 'categoryId');
  if (query.search) {
    const regex = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { sku: regex }, { barcode: regex }];
  }

  const [products, total] = await Promise.all([
    Product.find(filter).populate('categoryId', 'name slug').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Product.countDocuments(filter),
  ]);

  // Attach aggregated inventory snapshot cleanly without N+1 queries
  const productIds = products.map((p) => p._id);
  const invRows = await Inventory.find({ organizationId, productId: { $in: productIds } }).lean();
  const invMap = new Map();
  for (const row of invRows) {
    const key = String(row.productId);
    const curr = invMap.get(key) || { onHandQty: 0, reservedQty: 0, availableQty: 0 };
    curr.onHandQty += row.onHandQty;
    curr.reservedQty += row.reservedQty;
    curr.availableQty += Math.max(0, row.onHandQty - row.reservedQty);
    invMap.set(key, curr);
  }

  const enriched = products.map((p) => ({
    ...p,
    stock: invMap.get(String(p._id)) || { onHandQty: 0, reservedQty: 0, availableQty: 0 },
  }));

  return { items: enriched, meta: buildPaginationMeta(page, limit, total) };
}

export async function createProduct(organizationId, payload, auth) {
  const sku = payload.sku.toUpperCase().trim();
  const existing = await Product.findOne({ organizationId, sku }).lean();
  if (existing) {
    throw new AppError(`SKU "${sku}" already exists in this organization`, {
      statusCode: 409,
      code: 'DUPLICATE_SKU',
    });
  }

  if (payload.categoryId) {
    const cat = await Category.findOne({
      _id: assertObjectId(payload.categoryId, 'categoryId'),
      organizationId,
    }).lean();
    if (!cat) throw new AppError('Category not found', { statusCode: 404, code: 'CATEGORY_NOT_FOUND' });
  }

  return runInTransaction(async (session) => {
    const [product] = await Product.create(
      [
        {
          organizationId,
          categoryId: payload.categoryId || null,
          name: payload.name,
          sku,
          barcode: payload.barcode || '',
          description: payload.description || '',
          unit: payload.unit || 'pcs',
          purchasePrice: payload.purchasePrice,
          sellingPrice: payload.sellingPrice,
          taxRate: payload.taxRate ?? 18,
          reorderThreshold: payload.reorderThreshold ?? 10,
          safetyStock: payload.safetyStock ?? 5,
          preferredSupplierId: payload.preferredSupplierId || null,
          createdBy: auth.userId,
        },
      ],
      { session },
    );

    const warehouseCode = (payload.warehouseCode || 'MAIN').toUpperCase();
    await Inventory.create(
      [
        {
          organizationId,
          productId: product._id,
          warehouseCode,
          binLocation: payload.binLocation || '',
          onHandQty: 0,
          reservedQty: 0,
        },
      ],
      { session },
    );

    if (payload.initialStock && payload.initialStock > 0) {
      await applyMovement({
        organizationId,
        productId: product._id,
        warehouseCode,
        type: 'ADJUSTMENT_IN',
        quantity: payload.initialStock,
        referenceType: 'MANUAL',
        reason: 'Opening stock balance',
        performedBy: auth.userId,
        session,
      });
    }

    await recordAudit({
      organizationId,
      actorUserId: auth.userId,
      actorRole: auth.role,
      action: 'PRODUCT_CREATED',
      entityType: 'Product',
      entityId: product._id,
      afterState: { sku: product.sku, name: product.name },
      session,
    });

    return product.toObject();
  });
}

export async function getProductById(organizationId, productId) {
  const id = assertObjectId(productId, 'productId');
  const product = await Product.findOne({ _id: id, organizationId })
    .populate('categoryId', 'name slug')
    .lean();
  if (!product) throw new AppError('Product not found', { statusCode: 404, code: 'NOT_FOUND' });

  const inventory = await Inventory.find({ organizationId, productId: id }).lean();
  const totals = inventory.reduce(
    (acc, row) => {
      acc.onHandQty += row.onHandQty;
      acc.reservedQty += row.reservedQty;
      acc.availableQty += Math.max(0, row.onHandQty - row.reservedQty);
      return acc;
    },
    { onHandQty: 0, reservedQty: 0, availableQty: 0 },
  );

  return { ...product, stock: totals, warehouses: inventory };
}

export async function updateProduct(organizationId, productId, payload, auth) {
  const id = assertObjectId(productId, 'productId');
  const existing = await Product.findOne({ _id: id, organizationId }).lean();
  if (!existing) throw new AppError('Product not found', { statusCode: 404, code: 'NOT_FOUND' });

  if (payload.sku && payload.sku.toUpperCase() !== existing.sku) {
    const dup = await Product.findOne({
      organizationId,
      sku: payload.sku.toUpperCase(),
      _id: { $ne: id },
    }).lean();
    if (dup) throw new AppError('SKU already exists', { statusCode: 409, code: 'DUPLICATE_SKU' });
  }

  const allowed = {};
  for (const field of [
    'name',
    'sku',
    'barcode',
    'description',
    'unit',
    'categoryId',
    'purchasePrice',
    'sellingPrice',
    'taxRate',
    'reorderThreshold',
    'safetyStock',
    'preferredSupplierId',
    'isActive',
  ]) {
    if (payload[field] !== undefined) allowed[field] = payload[field];
  }

  const updated = await Product.findOneAndUpdate(
    { _id: id, organizationId },
    { $set: allowed },
    { new: true, runValidators: true },
  ).lean();

  await recordAudit({
    organizationId,
    actorUserId: auth.userId,
    actorRole: auth.role,
    action: 'PRODUCT_UPDATED',
    entityType: 'Product',
    entityId: id,
    beforeState: { sellingPrice: existing.sellingPrice, reorderThreshold: existing.reorderThreshold },
    afterState: { sellingPrice: updated.sellingPrice, reorderThreshold: updated.reorderThreshold },
  });

  return updated;
}

export async function deleteProduct(organizationId, productId, auth) {
  const id = assertObjectId(productId, 'productId');
  const inv = await Inventory.findOne({
    organizationId,
    productId: id,
    $or: [{ onHandQty: { $gt: 0 } }, { reservedQty: { $gt: 0 } }],
  }).lean();
  if (inv) {
    throw new AppError('Cannot deactivate/delete product with non-zero stock or reservations', {
      statusCode: 409,
      code: 'PRODUCT_HAS_ACTIVE_STOCK',
    });
  }

  const updated = await Product.findOneAndUpdate(
    { _id: id, organizationId },
    { $set: { isActive: false } },
    { new: true },
  ).lean();
  if (!updated) throw new AppError('Product not found', { statusCode: 404, code: 'NOT_FOUND' });

  await recordAudit({
    organizationId,
    actorUserId: auth.userId,
    actorRole: auth.role,
    action: 'PRODUCT_DEACTIVATED',
    entityType: 'Product',
    entityId: id,
  });

  return updated;
}
