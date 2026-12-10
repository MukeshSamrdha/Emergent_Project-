import { env } from '../config/env.js';
import { ROLES } from '../constants/roles.js';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';
import { AppError } from '../utils/AppError.js';
import { parsePagination, buildPaginationMeta, assertObjectId } from '../utils/dbHelpers.js';
import { hashPassword, hashToken, generateRandomToken, sanitizeUser, verifyPassword } from './authService.js';
import { recordAudit } from './auditService.js';
import { sendEmail } from './emailService.js';

export async function listOrganizationUsers(organizationId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { organizationId };
  if (query.role) filter.roleName = query.role;
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    User.countDocuments(filter),
  ]);

  return {
    items: items.map(sanitizeUser),
    meta: buildPaginationMeta(page, limit, total),
  };
}

export async function inviteUser(organizationId, payload, auth) {
  if (payload.role === ROLES.SUPER_ADMIN) {
    throw new AppError('Cannot invite SUPER_ADMIN into tenant workspace', {
      statusCode: 403,
      code: 'FORBIDDEN_ROLE',
    });
  }

  const existing = await User.findOne({ email: payload.email.toLowerCase() }).lean();
  if (existing) {
    throw new AppError('User with this email already exists', {
      statusCode: 409,
      code: 'EMAIL_ALREADY_EXISTS',
    });
  }

  const rawInviteToken = generateRandomToken(32);

  const user = await User.create({
    organizationId,
    roleName: payload.role,
    firstName: payload.firstName,
    lastName: payload.lastName,
    email: payload.email.toLowerCase(),
    phone: payload.phone || '',
    linkedCustomerId: payload.linkedCustomerId || null,
    linkedSupplierId: payload.linkedSupplierId || null,
    status: 'INVITED',
    inviteTokenHash: hashToken(rawInviteToken),
    inviteExpiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000),
  });

  await sendEmail({
    to: user.email,
    subject: 'You are invited to StockPilot',
    text: `Accept invitation with token: ${rawInviteToken} (${env.appBaseUrl}/accept-invite?token=${rawInviteToken})`,
  });

  await recordAudit({
    organizationId,
    actorUserId: auth.userId,
    actorRole: auth.role,
    action: 'USER_INVITED',
    entityType: 'User',
    entityId: user._id,
    afterState: { email: user.email, role: user.roleName },
    metadata: { requestId: auth.requestId },
  });

  return {
    user: sanitizeUser(user),
    inviteTokenDevPreview: env.nodeEnv === 'test' ? rawInviteToken : undefined,
  };
}

export async function acceptInvite({ token, password, phone }) {
  const user = await User.findOne({
    inviteTokenHash: hashToken(token),
    inviteExpiresAt: { $gt: new Date() },
    status: 'INVITED',
  });

  if (!user) {
    throw new AppError('Invalid or expired invitation token', {
      statusCode: 400,
      code: 'INVALID_INVITE_TOKEN',
    });
  }

  user.passwordHash = await hashPassword(password);
  if (phone) user.phone = phone;
  user.status = 'ACTIVE';
  user.emailVerified = true;
  user.inviteTokenHash = null;
  user.inviteExpiresAt = null;
  await user.save();

  return sanitizeUser(user);
}

export async function updateUserRole(organizationId, targetUserId, newRole, auth) {
  if (newRole === ROLES.SUPER_ADMIN) {
    throw new AppError('Cannot assign SUPER_ADMIN role', { statusCode: 403, code: 'FORBIDDEN_ROLE' });
  }
  const id = assertObjectId(targetUserId, 'userId');
  const user = await User.findOne({ _id: id, organizationId });
  if (!user) {
    throw new AppError('User not found', { statusCode: 404, code: 'NOT_FOUND' });
  }

  const prevRole = user.roleName;
  user.roleName = newRole;
  await user.save();

  await recordAudit({
    organizationId,
    actorUserId: auth.userId,
    actorRole: auth.role,
    action: 'USER_ROLE_CHANGED',
    entityType: 'User',
    entityId: user._id,
    beforeState: { role: prevRole },
    afterState: { role: newRole },
    metadata: { requestId: auth.requestId },
  });

  return sanitizeUser(user);
}

export async function updateUserStatus(organizationId, targetUserId, status, auth) {
  const id = assertObjectId(targetUserId, 'userId');
  if (String(id) === String(auth.userId) && status === 'DEACTIVATED') {
    throw new AppError('Cannot deactivate your own active account', {
      statusCode: 400,
      code: 'SELF_DEACTIVATION_FORBIDDEN',
    });
  }

  const user = await User.findOne({ _id: id, organizationId });
  if (!user) {
    throw new AppError('User not found', { statusCode: 404, code: 'NOT_FOUND' });
  }

  const prevStatus = user.status;
  user.status = status;
  await user.save();

  if (status === 'DEACTIVATED') {
    await Session.updateMany(
      { userId: user._id, isRevoked: false },
      { $set: { isRevoked: true, revokedAt: new Date() } },
    );
  }

  await recordAudit({
    organizationId,
    actorUserId: auth.userId,
    actorRole: auth.role,
    action: 'USER_STATUS_CHANGED',
    entityType: 'User',
    entityId: user._id,
    beforeState: { status: prevStatus },
    afterState: { status },
    metadata: { requestId: auth.requestId },
  });

  return sanitizeUser(user);
}

export async function updateMyProfile(userId, payload) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError('User not found', { statusCode: 404, code: 'NOT_FOUND' });
  }

  if (payload.firstName) user.firstName = payload.firstName;
  if (payload.lastName) user.lastName = payload.lastName;
  if (payload.phone !== undefined) user.phone = payload.phone;

  if (payload.newPassword) {
    const valid = await verifyPassword(user.passwordHash, payload.currentPassword || '');
    if (!valid) {
      throw new AppError('Current password is incorrect', {
        statusCode: 400,
        code: 'INVALID_CURRENT_PASSWORD',
      });
    }
    user.passwordHash = await hashPassword(payload.newPassword);
  }

  await user.save();
  return sanitizeUser(user);
}
