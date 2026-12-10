import crypto from 'node:crypto';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ROLES } from '../constants/roles.js';
import { Organization } from '../models/Organization.js';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';
import { AppError } from '../utils/AppError.js';
import { runInTransaction, assertObjectId } from '../utils/dbHelpers.js';
import { recordAudit } from './auditService.js';
import { sendEmail } from './emailService.js';

const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const PASSWORD_POLICY = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{10,128}$/;

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function generateRandomToken(bytes = 48) {
  return crypto.randomBytes(bytes).toString('hex');
}

export async function hashPassword(password) {
  if (!PASSWORD_POLICY.test(password)) {
    throw new AppError(
      'Password must be 10-128 characters and include uppercase, lowercase, number, and special character.',
      { statusCode: 400, code: 'WEAK_PASSWORD' },
    );
  }
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
}

export async function verifyPassword(hash, candidate) {
  if (!hash) return false;
  return argon2.verify(hash, candidate);
}

function slugifyOrgName(name) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 48);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'org'}-${suffix}`;
}

function signAccessToken(user, sessionId) {
  return jwt.sign(
    {
      sub: String(user._id),
      orgId: user.organizationId ? String(user.organizationId) : null,
      role: user.roleName,
      sid: String(sessionId),
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn },
  );
}

async function issueSessionTokens({ user, userAgent = '', ipAddress = '', familyId = null, session = null }) {
  const rawRefreshToken = generateRandomToken(48);
  const refreshTokenHash = hashToken(rawRefreshToken);
  const tokenFamilyId = familyId || crypto.randomUUID();
  const expiresAt = new Date(Date.now() + env.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000);

  const [createdSession] = await Session.create(
    [
      {
        userId: user._id,
        organizationId: user.organizationId || null,
        tokenFamilyId,
        refreshTokenHash,
        userAgent,
        ipAddress,
        expiresAt,
      },
    ],
    session ? { session } : undefined,
  );

  const accessToken = signAccessToken(user, createdSession._id);
  return { accessToken, refreshToken: rawRefreshToken, session: createdSession };
}

export function sanitizeUser(user) {
  return {
    id: String(user._id),
    organizationId: user.organizationId ? String(user.organizationId) : null,
    role: user.roleName,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    phone: user.phone,
    emailVerified: user.emailVerified,
    status: user.status,
    linkedCustomerId: user.linkedCustomerId ? String(user.linkedCustomerId) : null,
    linkedSupplierId: user.linkedSupplierId ? String(user.linkedSupplierId) : null,
  };
}

export async function registerBusiness(payload, meta = {}) {
  const existingUser = await User.findOne({ email: payload.email.toLowerCase() }).lean();
  if (existingUser) {
    throw new AppError('An account with this email already exists', {
      statusCode: 409,
      code: 'EMAIL_ALREADY_EXISTS',
    });
  }

  const passwordHash = await hashPassword(payload.password);
  const rawVerifyToken = generateRandomToken(32);

  const result = await runInTransaction(async (session) => {
    const [org] = await Organization.create(
      [
        {
          name: payload.organizationName,
          slug: slugifyOrgName(payload.organizationName),
          businessType: payload.businessType || 'WHOLESALE_DISTRIBUTION',
          currency: payload.currency || 'INR',
        },
      ],
      { session },
    );

    const [user] = await User.create(
      [
        {
          organizationId: org._id,
          roleName: ROLES.BUSINESS_OWNER,
          firstName: payload.firstName,
          lastName: payload.lastName,
          email: payload.email.toLowerCase(),
          passwordHash,
          phone: payload.phone || '',
          emailVerified: false,
          emailVerifyTokenHash: hashToken(rawVerifyToken),
          emailVerifyExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          status: 'ACTIVE',
        },
      ],
      { session },
    );

    const tokens = await issueSessionTokens({
      user,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
      session,
    });

    await recordAudit({
      organizationId: org._id,
      actorUserId: user._id,
      actorRole: ROLES.BUSINESS_OWNER,
      action: 'BUSINESS_REGISTERED',
      entityType: 'Organization',
      entityId: org._id,
      afterState: { organizationName: org.name, ownerEmail: user.email },
      metadata: { requestId: meta.requestId },
      session,
    });

    return { org, user, tokens };
  });

  await sendEmail({
    to: result.user.email,
    subject: 'Verify your StockPilot email',
    text: `Verify your email using token: ${rawVerifyToken} (${env.appBaseUrl}/verify-email?token=${rawVerifyToken})`,
  });

  return {
    user: sanitizeUser(result.user),
    organization: {
      id: String(result.org._id),
      name: result.org.name,
      slug: result.org.slug,
      onboardingCompleted: result.org.onboardingCompleted,
    },
    accessToken: result.tokens.accessToken,
    refreshToken: result.tokens.refreshToken,
    verificationTokenDevPreview: env.nodeEnv === 'test' ? rawVerifyToken : undefined,
  };
}

export async function login({ email, password }, meta = {}) {
  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  if (!user) {
    throw new AppError('Invalid email or password', { statusCode: 401, code: 'INVALID_CREDENTIALS' });
  }

  if (user.status !== 'ACTIVE') {
    throw new AppError('Account is inactive or pending invitation acceptance', {
      statusCode: 403,
      code: 'ACCOUNT_INACTIVE',
    });
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    throw new AppError('Account temporarily locked due to repeated failed login attempts', {
      statusCode: 423,
      code: 'ACCOUNT_LOCKED',
    });
  }

  const valid = await verifyPassword(user.passwordHash, password);
  if (!valid) {
    const attempts = (user.failedLoginAttempts || 0) + 1;
    const update = { failedLoginAttempts: attempts };
    if (attempts >= MAX_LOGIN_ATTEMPTS) {
      update.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
    }
    await User.updateOne({ _id: user._id }, { $set: update });
    throw new AppError('Invalid email or password', { statusCode: 401, code: 'INVALID_CREDENTIALS' });
  }

  let organization = null;
  if (user.organizationId) {
    organization = await Organization.findById(user.organizationId).lean();
    if (!organization || organization.status !== 'ACTIVE') {
      throw new AppError('Organization is suspended', {
        statusCode: 403,
        code: 'ORGANIZATION_SUSPENDED',
      });
    }
  }

  await User.updateOne(
    { _id: user._id },
    { $set: { failedLoginAttempts: 0, lockUntil: null, lastLoginAt: new Date() } },
  );

  const tokens = await issueSessionTokens({
    user,
    userAgent: meta.userAgent,
    ipAddress: meta.ipAddress,
  });

  await recordAudit({
    organizationId: user.organizationId,
    actorUserId: user._id,
    actorRole: user.roleName,
    action: 'USER_LOGIN',
    entityType: 'User',
    entityId: user._id,
    metadata: { requestId: meta.requestId, ipAddress: meta.ipAddress },
  });

  return {
    user: sanitizeUser(user),
    organization: organization
      ? {
          id: String(organization._id),
          name: organization.name,
          slug: organization.slug,
          onboardingCompleted: organization.onboardingCompleted,
          currency: organization.currency,
        }
      : null,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
  };
}

export async function refreshSession(rawRefreshToken, meta = {}) {
  if (!rawRefreshToken) {
    throw new AppError('Refresh token missing', { statusCode: 401, code: 'REFRESH_TOKEN_MISSING' });
  }

  const tokenHash = hashToken(rawRefreshToken);
  const existingSession = await Session.findOne({ refreshTokenHash: tokenHash });

  if (!existingSession) {
    throw new AppError('Invalid refresh token', { statusCode: 401, code: 'REFRESH_TOKEN_INVALID' });
  }

  // Reuse detection: if a previously rotated/revoked token is replayed, revoke entire family
  if (existingSession.isRevoked) {
    await Session.updateMany(
      { tokenFamilyId: existingSession.tokenFamilyId, isRevoked: false },
      { $set: { isRevoked: true, revokedAt: new Date() } },
    );
    throw new AppError('Refresh token reuse detected; session family revoked', {
      statusCode: 401,
      code: 'REFRESH_TOKEN_REUSE_DETECTED',
    });
  }

  if (existingSession.expiresAt <= new Date()) {
    throw new AppError('Refresh token expired', { statusCode: 401, code: 'REFRESH_TOKEN_EXPIRED' });
  }

  const user = await User.findById(existingSession.userId).lean();
  if (!user || user.status !== 'ACTIVE') {
    throw new AppError('User account inactive', { statusCode: 403, code: 'ACCOUNT_INACTIVE' });
  }

  const rotated = await runInTransaction(async (session) => {
    await Session.updateOne(
      { _id: existingSession._id },
      { $set: { isRevoked: true, revokedAt: new Date() } },
      { session },
    );

    return issueSessionTokens({
      user,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
      familyId: existingSession.tokenFamilyId,
      session,
    });
  });

  return {
    accessToken: rotated.accessToken,
    refreshToken: rotated.refreshToken,
    user: sanitizeUser(user),
  };
}

export async function logoutSession(rawRefreshToken, authContext = null) {
  if (rawRefreshToken) {
    await Session.updateOne(
      { refreshTokenHash: hashToken(rawRefreshToken), isRevoked: false },
      { $set: { isRevoked: true, revokedAt: new Date() } },
    );
  }
  if (authContext?.sessionId) {
    await Session.updateOne(
      { _id: authContext.sessionId, isRevoked: false },
      { $set: { isRevoked: true, revokedAt: new Date() } },
    );
  }
}

export async function verifyEmailToken(rawToken) {
  const user = await User.findOne({
    emailVerifyTokenHash: hashToken(rawToken),
    emailVerifyExpiresAt: { $gt: new Date() },
  });

  if (!user) {
    throw new AppError('Invalid or expired verification token', {
      statusCode: 400,
      code: 'INVALID_VERIFICATION_TOKEN',
    });
  }

  user.emailVerified = true;
  user.emailVerifyTokenHash = null;
  user.emailVerifyExpiresAt = null;
  await user.save();

  return { verified: true, email: user.email };
}

export async function requestPasswordReset(email) {
  const user = await User.findOne({ email: email.toLowerCase(), status: 'ACTIVE' });
  if (!user) {
    // Do not leak email existence
    return { sent: true };
  }

  const rawResetToken = generateRandomToken(32);
  user.passwordResetTokenHash = hashToken(rawResetToken);
  user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
  await user.save();

  await sendEmail({
    to: user.email,
    subject: 'StockPilot Password Reset',
    text: `Reset your password with token: ${rawResetToken} (${env.appBaseUrl}/reset-password?token=${rawResetToken})`,
  });

  return {
    sent: true,
    resetTokenDevPreview: env.nodeEnv === 'test' ? rawResetToken : undefined,
  };
}

export async function resetPassword(rawToken, newPassword) {
  const user = await User.findOne({
    passwordResetTokenHash: hashToken(rawToken),
    passwordResetExpiresAt: { $gt: new Date() },
  });

  if (!user) {
    throw new AppError('Invalid or expired password reset token', {
      statusCode: 400,
      code: 'INVALID_RESET_TOKEN',
    });
  }

  const passwordHash = await hashPassword(newPassword);

  await runInTransaction(async (session) => {
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordHash,
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
          failedLoginAttempts: 0,
          lockUntil: null,
        },
      },
      { session },
    );

    await Session.updateMany(
      { userId: user._id, isRevoked: false },
      { $set: { isRevoked: true, revokedAt: new Date() } },
      { session },
    );

    await recordAudit({
      organizationId: user.organizationId,
      actorUserId: user._id,
      actorRole: user.roleName,
      action: 'PASSWORD_RESET',
      entityType: 'User',
      entityId: user._id,
      session,
    });
  });

  return { reset: true };
}

export async function listUserSessions(userId) {
  const sessions = await Session.find({
    userId,
    isRevoked: false,
    expiresAt: { $gt: new Date() },
  })
    .sort({ createdAt: -1 })
    .select('_id userAgent ipAddress createdAt expiresAt')
    .lean();
  return sessions.map((s) => ({
    id: String(s._id),
    userAgent: s.userAgent,
    ipAddress: s.ipAddress,
    createdAt: s.createdAt,
    expiresAt: s.expiresAt,
  }));
}

export async function revokeUserSession(userId, sessionId) {
  const validId = assertObjectId(sessionId, 'sessionId');
  const updated = await Session.findOneAndUpdate(
    { _id: validId, userId, isRevoked: false },
    { $set: { isRevoked: true, revokedAt: new Date() } },
    { new: true },
  );
  if (!updated) {
    throw new AppError('Session not found', { statusCode: 404, code: 'NOT_FOUND' });
  }
  return { revoked: true };
}
