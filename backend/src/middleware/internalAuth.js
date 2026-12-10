import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const MAX_SKEW_SECONDS = 60;

function timingSafeCompare(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Computes canonical HMAC-SHA256 signature for Node <-> Python internal API calls.
 */
export function computeInternalSignature({ timestamp, method, path, rawBody = '', orgId = '', userId = '', role = '' }) {
  const payload = `${timestamp}:${method.toUpperCase()}:${path}:${rawBody}:${orgId}:${userId}:${role}`;
  return crypto.createHmac('sha256', env.internalHmacSecret).update(payload).digest('hex');
}

/**
 * Verifies authenticated internal service-to-service requests from the Python AI service.
 */
export function verifyInternalServiceAuth(req, _res, next) {
  const token = req.headers['x-internal-token'];
  const timestampHeader = req.headers['x-internal-timestamp'];
  const signature = req.headers['x-internal-signature'];

  if (!token || !timestampHeader || !signature) {
    return next(
      new AppError('Missing internal service authentication headers', {
        statusCode: 401,
        code: 'INTERNAL_AUTH_REQUIRED',
      }),
    );
  }

  if (!timingSafeCompare(token, env.internalServiceToken)) {
    return next(
      new AppError('Invalid internal service token', {
        statusCode: 403,
        code: 'INTERNAL_AUTH_INVALID',
      }),
    );
  }

  const timestamp = Number(timestampHeader);
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(timestamp) || Math.abs(nowSeconds - timestamp) > MAX_SKEW_SECONDS) {
    return next(
      new AppError('Internal request timestamp expired or invalid', {
        statusCode: 401,
        code: 'INTERNAL_TIMESTAMP_EXPIRED',
      }),
    );
  }

  const orgId = String(req.headers['x-tenant-org-id'] || '');
  const userId = String(req.headers['x-tenant-user-id'] || '');
  const role = String(req.headers['x-tenant-role'] || '');
  const rawBody = req.rawBody ?? (req.body && Object.keys(req.body).length > 0 ? JSON.stringify(req.body) : '');

  const expectedSignature = computeInternalSignature({
    timestamp: String(timestampHeader),
    method: req.method,
    path: req.originalUrl.split('?')[0],
    rawBody,
    orgId,
    userId,
    role,
  });

  if (!timingSafeCompare(signature, expectedSignature)) {
    return next(
      new AppError('Invalid internal request HMAC signature', {
        statusCode: 403,
        code: 'INTERNAL_SIGNATURE_INVALID',
      }),
    );
  }

  req.internalContext = {
    organizationId: orgId || null,
    userId: userId || null,
    role: role || null,
  };

  return next();
}
