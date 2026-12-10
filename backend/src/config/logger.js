import pino from 'pino';
import { env } from './env.js';

/**
 * Structured JSON logger with automatic secret/header redaction.
 */
export const logger = pino({
  level: env.logLevel,
  base: {
    service: 'stockpilot-backend',
    env: env.nodeEnv,
  },
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-internal-token"]',
      'req.headers["x-internal-signature"]',
      '*.password',
      '*.passwordHash',
      '*.refreshToken',
      '*.token',
    ],
    censor: '[REDACTED]',
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});
