import { AppError } from '../utils/AppError.js';

/**
 * Recursively rejects object keys starting with '$' or containing '.' to prevent
 * MongoDB operator injection in req.body, req.query, and req.params.
 */
function assertSafeObject(value, pathLabel) {
  if (value === null || typeof value !== 'object') {
    return;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      assertSafeObject(value[i], `${pathLabel}[${i}]`);
    }
    return;
  }

  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.')) {
      throw new AppError(`Invalid field key detected at ${pathLabel}`, {
        statusCode: 400,
        code: 'INVALID_INPUT_KEY',
      });
    }
    assertSafeObject(value[key], `${pathLabel}.${key}`);
  }
}

export function sanitizeRequestMiddleware(req, _res, next) {
  assertSafeObject(req.body, 'body');
  assertSafeObject(req.query, 'query');
  assertSafeObject(req.params, 'params');
  next();
}
