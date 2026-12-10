import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

let lastConnectionError = null;

/**
 * Connect to MongoDB with short server-selection timeout so startup never hangs indefinitely.
 * Returns { connected: boolean, error?: string } so health/readiness endpoints reflect accurate state.
 */
export async function connectDatabase() {
  if (!env.mongodbUri) {
    lastConnectionError = 'MONGODB_URI is not configured';
    logger.warn({ err: lastConnectionError }, 'MongoDB URI missing; running without DB connection');
    return { connected: false, error: lastConnectionError };
  }

  try {
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 3000,
      maxPoolSize: 20,
    });
    lastConnectionError = null;
    logger.info('MongoDB connected successfully');
    return { connected: true };
  } catch (err) {
    lastConnectionError = err.message;
    logger.warn({ err: err.message }, 'MongoDB unavailable during startup; readiness will report degraded');
    return { connected: false, error: lastConnectionError };
  }
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected');
  }
}

export function getDatabaseStatus() {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  const readyState = mongoose.connection.readyState;
  return {
    status: readyState === 1 ? 'up' : 'down',
    state: states[readyState] || 'unknown',
    error: readyState === 1 ? null : lastConnectionError,
  };
}
