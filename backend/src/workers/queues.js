import { Queue } from 'bullmq';
import { getRedisClient } from '../config/redis.js';
import { logger } from '../config/logger.js';

export const QUEUE_NAMES = {
  AI_TASKS: 'ai-tasks',
  NOTIFICATIONS: 'notifications',
  FINANCE_SCHEDULER: 'finance-scheduler',
  INVENTORY_ALERTS: 'inventory-alerts',
};

const queues = new Map();

export function getQueue(name) {
  const redis = getRedisClient();
  if (!redis || redis.status !== 'ready') {
    return null;
  }
  if (!queues.has(name)) {
    queues.set(name, new Queue(name, { connection: redis }));
  }
  return queues.get(name);
}

export async function enqueueJob(queueName, jobName, data, opts = {}) {
  const queue = getQueue(queueName);
  if (!queue) {
    logger.debug({ queueName, jobName }, 'Redis offline; job skipped from async queue');
    return null;
  }
  return queue.add(jobName, data, {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: 100,
    removeOnFail: 200,
    ...opts,
  });
}

export async function closeQueues() {
  await Promise.all([...queues.values()].map((q) => q.close()));
  queues.clear();
}
