import crypto from 'node:crypto';

const SAFE_REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Ensures every incoming request has a validated correlation ID returned in X-Request-Id.
 */
export function requestIdMiddleware(req, res, next) {
  const incoming = req.headers['x-request-id'];
  const requestId =
    typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming)
      ? incoming
      : `req_${crypto.randomUUID().replace(/-/g, '')}`;

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}
