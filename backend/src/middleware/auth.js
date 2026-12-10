import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { hasPermission } from '../constants/roles.js';
import { User } from '../models/User.js';
import { Organization } from '../models/Organization.js';
import { Session } from '../models/Session.js';

/**
 * Verifies Bearer JWT access token, validates active session/user/organization,
 * and attaches authoritative req.auth tenant context.
 */
export async function requireAuth(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required', {
        statusCode: 401,
        code: 'AUTH_REQUIRED',
      });
    }

    const token = authHeader.slice(7).trim();
    let payload;
    try {
      payload = jwt.verify(token, env.jwtAccessSecret);
    } catch (err) {
      throw new AppError(
        err.name === 'TokenExpiredError' ? 'Access token expired' : 'Invalid access token',
        { statusCode: 401, code: err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID' },
      );
    }

    const [session, user] = await Promise.all([
      Session.findOne({
        _id: payload.sid,
        userId: payload.sub,
        isRevoked: false,
        expiresAt: { $gt: new Date() },
      }).lean(),
      User.findById(payload.sub).lean(),
    ]);

    if (!session || !user) {
      throw new AppError('Session is invalid or revoked', {
        statusCode: 401,
        code: 'SESSION_REVOKED',
      });
    }

    if (user.status !== 'ACTIVE') {
      throw new AppError('User account is not active', {
        statusCode: 403,
        code: 'ACCOUNT_INACTIVE',
      });
    }

    let organization = null;
    if (user.organizationId) {
      organization = await Organization.findById(user.organizationId).lean();
      if (!organization || organization.status !== 'ACTIVE') {
        throw new AppError('Organization is suspended or unavailable', {
          statusCode: 403,
          code: 'ORGANIZATION_SUSPENDED',
        });
      }
    }

    req.auth = {
      userId: user._id,
      organizationId: user.organizationId || null,
      role: user.roleName,
      sessionId: session._id,
      email: user.email,
      linkedCustomerId: user.linkedCustomerId || null,
      linkedSupplierId: user.linkedSupplierId || null,
      requestId: req.requestId,
    };

    return next();
  } catch (err) {
    return next(err);
  }
}

export function requirePermission(...requiredPermissions) {
  return (req, _res, next) => {
    if (!req.auth) {
      return next(new AppError('Authentication required', { statusCode: 401, code: 'AUTH_REQUIRED' }));
    }
    const allowed = requiredPermissions.every((perm) => hasPermission(req.auth.role, perm));
    if (!allowed) {
      return next(
        new AppError('Insufficient role permissions for this operation', {
          statusCode: 403,
          code: 'FORBIDDEN_ROLE',
        }),
      );
    }
    return next();
  };
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      return next(
        new AppError('Role not permitted for this operation', {
          statusCode: 403,
          code: 'FORBIDDEN_ROLE',
        }),
      );
    }
    return next();
  };
}

export function requireTenantOrg(req, _res, next) {
  if (!req.auth?.organizationId) {
    return next(
      new AppError('Tenant organization context required', {
        statusCode: 403,
        code: 'TENANT_CONTEXT_REQUIRED',
      }),
    );
  }
  return next();
}
