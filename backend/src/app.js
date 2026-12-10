import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';

import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { AppError } from './utils/AppError.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { sanitizeRequestMiddleware } from './middleware/sanitize.js';
import { notFoundHandler, globalErrorHandler } from './middleware/errorHandler.js';
import healthRoutes from './routes/healthRoutes.js';
import internalRoutes from './routes/internalRoutes.js';
import authRoutes from './routes/authRoutes.js';
import organizationRoutes from './routes/organizationRoutes.js';
import userRoutes from './routes/userRoutes.js';
import auditRoutes from './routes/auditRoutes.js';
import superAdminRoutes from './routes/superAdminRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import productRoutes from './routes/productRoutes.js';
import inventoryRoutes from './routes/inventoryRoutes.js';
import customerRoutes from './routes/customerRoutes.js';
import supplierRoutes from './routes/supplierRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import procurementRoutes from './routes/procurementRoutes.js';
import invoiceRoutes from './routes/invoiceRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import shipmentRoutes from './routes/shipmentRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import approvalRoutes from './routes/approvalRoutes.js';
import aiRoutes from './routes/aiRoutes.js';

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
        return callback(new AppError(`CORS origin denied: ${origin}`, { statusCode: 403, code: 'CORS_DENIED' }));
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
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/organizations', organizationRoutes);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/audit-logs', auditRoutes);
  app.use('/api/v1/super-admin', superAdminRoutes);
  app.use('/api/v1/categories', categoryRoutes);
  app.use('/api/v1/products', productRoutes);
  app.use('/api/v1/inventory', inventoryRoutes);
  app.use('/api/v1/customers', customerRoutes);
  app.use('/api/v1/suppliers', supplierRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/orders', orderRoutes);
  app.use('/api/v1/procurement', procurementRoutes);
  app.use('/api/v1/invoices', invoiceRoutes);
  app.use('/api/v1/payments', paymentRoutes);
  app.use('/api/v1/shipments', shipmentRoutes);
  app.use('/api/v1/dashboard', dashboardRoutes);
  app.use('/api/v1/approvals', approvalRoutes);
  app.use('/api/v1/ai', aiRoutes);
  app.use('/api/internal', internalRoutes);

  // 404 & Global Error Handler
  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
}
