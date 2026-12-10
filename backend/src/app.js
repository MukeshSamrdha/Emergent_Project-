import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';

import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { sanitizeRequestMiddleware } from './middleware/sanitize.js';
import { notFoundHandler, globalErrorHandler } from './middleware/errorHandler.js';
import healthRoutes from './routes/healthRoutes.js';
import internalRoutes from './routes/internalRoutes.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Correlation ID & structured HTTP logging
  app.use(requestIdMiddleware);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.requestId,
      autoLogging: env.nodeEnv !== 'test',
    }),
  );

  // Security headers & CORS allowlist
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // Allow server-to-server requests with no Origin header (e.g., curl, healthchecks)
        if (!origin || env.corsAllowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`CORS origin denied: ${origin}`));
      },
      credentials: true,
    }),
  );

  app.use(compression());
  app.use(cookieParser());

  // Body parsing with rawBody preservation for HMAC signature verification
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  // Baseline global rate limiting
  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: env.nodeEnv === 'test' ? 1000 : 300,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  // Reject NoSQL operator keys ($ / .)
  app.use(sanitizeRequestMiddleware);

  // Routes
  app.use('/api/v1', healthRoutes);
  app.use('/api/internal', internalRoutes);

  // 404 & Global Error Handler
  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
}
