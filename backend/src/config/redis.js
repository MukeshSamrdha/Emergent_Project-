import Redis from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

let redisClient = null;
let lastRedisError = null;

/**
 * Initializes an ioredis client with lazy connection and bounded retries so
 * core Express startup does not crash when Redis is offline in local dev.
 */
export async function connectRedis() {
  if (!env.redisUrl) {
    lastRedisError = 'REDIS_URL is not configured';
    logger.warn('REDIS_URL missing; Redis/BullMQ features unavailable');
    return { connected: false, error: lastRedisError };
  }

  redisClient = new Redis(env.redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    retryStrategy: () => null, // Do not spin infinitely during startup probe
  });

  redisClient.on('error', (err) => {
    lastRedisError = err.message;
  });

  try {
    await redisClient.connect();
    await redisClient.ping();
    lastRedisError = null;
    logger.info('Redis connected successfully');
    return { connected: true };
  } catch (err) {
    lastRedisError = err.message;
    logger.warn({ err: err.message }, 'Redis unavailable during startup; queue features degraded');
    return { connected: false, error: lastRedisError };
  }
}

export function getRedisClient() {
  return redisClient;
}

export function getRedisStatus() {
  if (!redisClient) {
    return { status: 'down', state: 'not_initialized', error: lastRedisError };
  }
  const isReady = redisClient.status === 'ready';
  return {
    status: isReady ? 'up' : 'down',
    state: redisClient.status,
    error: isReady ? null : lastRedisError,
  };
}

export async function disconnectRedis() {
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {
      redisClient.disconnect();
    }
    redisClient = null;
    logger.info('Redis disconnected');
  }
}
