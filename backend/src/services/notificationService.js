import { Notification } from '../models/Notification.js';
import { User } from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { parsePagination, buildPaginationMeta, assertObjectId } from '../utils/dbHelpers.js';

export async function createNotification({
  organizationId,
  recipientUserId = null,
  recipientRoles = [ROLES.BUSINESS_OWNER, ROLES.BUSINESS_ADMIN],
  type,
  title,
  message,
  severity = 'INFO',
  entityType = null,
  entityId = null,
  session = null,
}) {
  let recipients = [];
  if (recipientUserId) {
    recipients = [{ _id: recipientUserId }];
  } else {
    recipients = await User.find({
      organizationId,
      roleName: { $in: recipientRoles },
      status: 'ACTIVE',
    })
      .select('_id')
      .session(session || null)
      .lean();
  }

  if (recipients.length === 0) return [];

  const docs = recipients.map((u) => ({
    organizationId,
    recipientUserId: u._id,
    type,
    title,
    message,
    severity,
    entityType,
    entityId: entityId ? String(entityId) : null,
  }));

  return Notification.insertMany(docs, session ? { session } : undefined);
}

export async function listNotifications(organizationId, userId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { organizationId, recipientUserId: userId };
  if (query.unreadOnly === 'true') filter.isRead = false;

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ organizationId, recipientUserId: userId, isRead: false }),
  ]);

  return { items, unreadCount, meta: buildPaginationMeta(page, limit, total) };
}

export async function markNotificationRead(organizationId, userId, notificationId) {
  const id = assertObjectId(notificationId, 'notificationId');
  const updated = await Notification.findOneAndUpdate(
    { _id: id, organizationId, recipientUserId: userId },
    { $set: { isRead: true, readAt: new Date() } },
    { new: true },
  ).lean();
  return updated;
}

export async function markAllNotificationsRead(organizationId, userId) {
  const res = await Notification.updateMany(
    { organizationId, recipientUserId: userId, isRead: false },
    { $set: { isRead: true, readAt: new Date() } },
  );
  return { modifiedCount: res.modifiedCount };
}
