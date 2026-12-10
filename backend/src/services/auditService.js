import { AuditLog } from '../models/AuditLog.js';
import { parsePagination, buildPaginationMeta } from '../utils/dbHelpers.js';

export async function recordAudit({
  organizationId = null,
  actorUserId = null,
  actorRole = 'SYSTEM',
  actorType = 'USER',
  action,
  entityType,
  entityId = null,
  beforeState = null,
  afterState = null,
  metadata = {},
  session = null,
}) {
  const [entry] = await AuditLog.create(
    [
      {
        organizationId,
        actorUserId,
        actorRole,
        actorType,
        action,
        entityType,
        entityId: entityId ? String(entityId) : null,
        beforeState,
        afterState,
        metadata,
      },
    ],
    session ? { session } : undefined,
  );
  return entry;
}

export async function listAuditLogs(organizationId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { organizationId };
  if (query.entityType) filter.entityType = query.entityType;
  if (query.action) filter.action = query.action;

  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(filter),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, total) };
}
