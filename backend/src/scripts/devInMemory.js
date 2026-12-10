import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { connectRedis, disconnectRedis } from '../config/redis.js';
import { seedDatabase } from './seed.js';

/**
 * Local development launcher using an ephemeral MongoDB Replica Set when
 * local mongod/Docker is unavailable. Automatically seeds demo businesses.
 */
async function startDevInMemory() {
  if (env.nodeEnv === 'production') {
    throw new Error('devInMemory.js is strictly for local development.');
  }

  logger.info('Starting ephemeral MongoDB Replica Set for local development...');
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  await mongoose.connect(replSet.getUri());
  logger.info('Connected to ephemeral MongoDB Replica Set');

  const seedSummary = await seedDatabase();
  logger.info({ seedSummary }, 'Demo data seeded');

  await connectRedis();

  const app = createApp();
  const server = app.listen(env.port, () => {
    logger.info({ port: env.port }, 'StockPilot Stage 3 backend listening (in-memory replica set)');
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Shutting down dev server');
    server.close(async () => {
      await mongoose.disconnect();
      await replSet.stop();
      await disconnectRedis();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startDevInMemory().catch((err) => {
  logger.fatal({ err: err.message }, 'Failed to start devInMemory server');
  process.exit(1);
});
