import { Supplier } from '../models/Supplier.js';
import { SupplierProduct } from '../models/SupplierProduct.js';
import { Product } from '../models/Product.js';
import { AppError } from '../utils/AppError.js';
import { assertObjectId, parsePagination, buildPaginationMeta, round2 } from '../utils/dbHelpers.js';
import { recordAudit } from './auditService.js';

export async function listSuppliers(organizationId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { organizationId };
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    Supplier.find(filter).sort({ reliabilityScore: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    Supplier.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(page, limit, total) };
}

export async function createSupplier(organizationId, payload, auth) {
  const supplier = await Supplier.create({ organizationId, ...payload });
  await recordAudit({
    organizationId,
    actorUserId: auth.userId,
    actorRole: auth.role,
    action: 'SUPPLIER_CREATED',
    entityType: 'Supplier',
    entityId: supplier._id,
    afterState: { companyName: supplier.companyName },
  });
  return supplier.toObject();
}

export async function getSupplierById(organizationId, supplierId) {
  const id = assertObjectId(supplierId, 'supplierId');
  const supplier = await Supplier.findOne({ _id: id, organizationId }).lean();
  if (!supplier) throw new AppError('Supplier not found', { statusCode: 404, code: 'NOT_FOUND' });
  const catalog = await SupplierProduct.find({ organizationId, supplierId: id })
    .populate('productId', 'name sku unit')
    .lean();
  return { ...supplier, products: catalog };
}

export async function updateSupplier(organizationId, supplierId, payload) {
  const id = assertObjectId(supplierId, 'supplierId');
  const updated = await Supplier.findOneAndUpdate(
    { _id: id, organizationId },
    { $set: payload },
    { new: true, runValidators: true },
  ).lean();
  if (!updated) throw new AppError('Supplier not found', { statusCode: 404, code: 'NOT_FOUND' });
  return updated;
}

export async function upsertSupplierProduct(organizationId, supplierId, payload) {
  const supId = assertObjectId(supplierId, 'supplierId');
  const prodId = assertObjectId(payload.productId, 'productId');

  const [supplier, product] = await Promise.all([
    Supplier.findOne({ _id: supId, organizationId }).lean(),
    Product.findOne({ _id: prodId, organizationId }).lean(),
  ]);
  if (!supplier) throw new AppError('Supplier not found', { statusCode: 404, code: 'NOT_FOUND' });
  if (!product) throw new AppError('Product not found', { statusCode: 404, code: 'NOT_FOUND' });

  const doc = await SupplierProduct.findOneAndUpdate(
    { organizationId, supplierId: supId, productId: prodId },
    {
      $set: {
        supplierSku: payload.supplierSku || '',
        unitCost: payload.unitCost,
        moq: payload.moq ?? 1,
        leadTimeDays: payload.leadTimeDays ?? 5,
        isPreferred: Boolean(payload.isPreferred),
        isActive: payload.isActive !== undefined ? Boolean(payload.isActive) : true,
      },
    },
    { upsert: true, new: true, runValidators: true },
  ).lean();

  return doc;
}

/**
 * Deterministic multi-factor supplier comparison:
 * 45% price competitiveness + 30% reliability score + 25% lead time competitiveness.
 */
export async function compareSuppliersForProduct(organizationId, productId, requestedQty = 1) {
  const prodId = assertObjectId(productId, 'productId');
  const qty = Math.max(1, Number(requestedQty) || 1);

  const offerings = await SupplierProduct.find({
    organizationId,
    productId: prodId,
    isActive: true,
  })
    .populate('supplierId')
    .lean();

  const activeOfferings = offerings.filter((o) => o.supplierId && o.supplierId.status === 'ACTIVE');
  if (activeOfferings.length === 0) {
    return { productId: String(prodId), requestedQty: qty, suppliers: [] };
  }

  const minUnitCost = Math.min(...activeOfferings.map((o) => Math.max(0.01, o.unitCost)));
  const minLeadTime = Math.min(...activeOfferings.map((o) => Math.max(1, o.leadTimeDays)));

  const ranked = activeOfferings
    .map((o) => {
      const priceScore = (minUnitCost / Math.max(0.01, o.unitCost)) * 100;
      const reliabilityScore = o.supplierId.reliabilityScore ?? 85;
      const leadTimeScore = (minLeadTime / Math.max(1, o.leadTimeDays)) * 100;
      const totalScore = round2(priceScore * 0.45 + reliabilityScore * 0.3 + leadTimeScore * 0.25);

      return {
        supplierId: String(o.supplierId._id),
        companyName: o.supplierId.companyName,
        supplierName: o.supplierId.name,
        unitCost: o.unitCost,
        estimatedOrderCost: round2(o.unitCost * Math.max(qty, o.moq)),
        moq: o.moq,
        meetsMoq: qty >= o.moq,
        leadTimeDays: o.leadTimeDays,
        reliabilityScore,
        isPreferred: o.isPreferred,
        totalScore,
        scoreBreakdown: {
          priceScore: round2(priceScore),
          reliabilityScore: round2(reliabilityScore),
          leadTimeScore: round2(leadTimeScore),
        },
      };
    })
    .sort((a, b) => {
      if (a.meetsMoq !== b.meetsMoq) return a.meetsMoq ? -1 : 1;
      return b.totalScore - a.totalScore;
    });

  return { productId: String(prodId), requestedQty: qty, suppliers: ranked };
}
