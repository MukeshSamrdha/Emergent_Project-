import { Organization } from '../models/Organization.js';
import { AppError } from '../utils/AppError.js';
import { parsePagination, buildPaginationMeta, assertObjectId } from '../utils/dbHelpers.js';
import { recordAudit } from './auditService.js';

export async function getCurrentOrganization(organizationId) {
  const org = await Organization.findById(organizationId).lean();
  if (!org) {
    throw new AppError('Organization not found', { statusCode: 404, code: 'NOT_FOUND' });
  }
  return org;
}

export async function updateCurrentOrganization(organizationId, updates, auth) {
  const before = await Organization.findById(organizationId).lean();
  if (!before) {
    throw new AppError('Organization not found', { statusCode: 404, code: 'NOT_FOUND' });
  }

  const allowedUpdates = {};
  for (const key of ['name', 'businessType', 'taxId', 'currency', 'timezone', 'address', 'settings']) {
    if (updates[key] !== undefined) allowedUpdates[key] = updates[key];
  }

  const updated = await Organization.findByIdAndUpdate(
    organizationId,
    { $set: allowedUpdates },
    { new: true, runValidators: true },
  ).lean();

  await recordAudit({
    organizationId,
    actorUserId: auth.userId,
    actorRole: auth.role,
    action: 'ORGANIZATION_UPDATED',
    entityType: 'Organization',
    entityId: organizationId,
    beforeState: { name: before.name, currency: before.currency },
    afterState: { name: updated.name, currency: updated.currency },
    metadata: { requestId: auth.requestId },
  });

  return updated;
}

export async function completeOnboarding(organizationId, payload, auth) {
  const updated = await Organization.findByIdAndUpdate(
    organizationId,
    {
      $set: {
        taxId: payload.taxId ?? '',
        currency: payload.currency || 'INR',
        timezone: payload.timezone || 'Asia/Kolkata',
        address: payload.address || {},
        'settings.defaultTaxRate': payload.defaultTaxRate ?? 18,
        'settings.warehouses': payload.warehouses?.length ? payload.warehouses : ['MAIN'],
        onboardingCompleted: true,
      },
    },
    { new: true, runValidators: true },
  ).lean();

  if (!updated) {
    throw new AppError('Organization not found', { statusCode: 404, code: 'NOT_FOUND' });
  }

  await recordAudit({
    organizationId,
    actorUserId: auth.userId,
    actorRole: auth.role,
    action: 'ONBOARDING_COMPLETED',
    entityType: 'Organization',
    entityId: organizationId,
    metadata: { requestId: auth.requestId },
  });

  return updated;
}

export async function listAllOrganizations(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    Organization.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Organization.countDocuments(filter),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, total) };
}

export async function setOrganizationStatus(orgId, status, auth) {
  const id = assertObjectId(orgId, 'organizationId');
  const updated = await Organization.findByIdAndUpdate(id, { $set: { status } }, { new: true }).lean();
  if (!updated) {
    throw new AppError('Organization not found', { statusCode: 404, code: 'NOT_FOUND' });
  }

  await recordAudit({
    organizationId: updated._id,
    actorUserId: auth.userId,
    actorRole: auth.role,
    action: 'ORGANIZATION_STATUS_CHANGED',
    entityType: 'Organization',
    entityId: updated._id,
    afterState: { status },
    metadata: { requestId: auth.requestId },
  });

  return updated;
}
