import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

export function notFoundHandler(req, _res, next) {
  next(
    new AppError(`Route not found: ${req.method} ${req.originalUrl}`, {
      statusCode: 404,
      code: 'NOT_FOUND',
    }),
  );
}

// eslint-disable-next-line no-unused-vars
export function globalErrorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.isOperational ? err.message : 'An unexpected internal error occurred.';
  let details = err.details || [];

  if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Malformed JSON payload.';
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Validation failed.';
  }

  if (statusCode >= 500) {
    logger.error(
      {
        requestId: req.requestId,
        method: req.method,
        url: req.originalUrl,
        err: err.message,
        stack: env.nodeEnv === 'development' ? err.stack : undefined,
      },
      'Unhandled server error',
    );
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message: env.nodeEnv === 'development' && !err.isOperational ? err.message : message,
      details,
    },
    requestId: req.requestId,
  });
}
