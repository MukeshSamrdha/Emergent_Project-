import { env } from '../config/env.js';
import { getDatabaseStatus } from '../config/database.js';
import { getRedisStatus } from '../config/redis.js';

/**
 * Probes the Python AI service /health endpoint with a strict 1.5s timeout.
 * AI unavailability does NOT fail core ERP readiness, matching ADR-006.
 */
async function probeAiService() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);
  try {
    const response = await fetch(`${env.aiServiceUrl}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!response.ok) {
      return { status: 'down', httpStatus: response.status };
    }
    const payload = await response.json();
    return { status: 'up', service: payload.service || 'stockpilot-ai-service' };
  } catch (err) {
    return { status: 'down', error: err.name === 'AbortError' ? 'timeout' : err.message };
  } finally {
    clearTimeout(timeout);
  }
}

export function getLivenessReport() {
  return {
    service: 'stockpilot-backend',
    status: 'up',
    environment: env.nodeEnv,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  };
}

export async function getReadinessReport() {
  const mongodb = getDatabaseStatus();
  const redis = getRedisStatus();
  const aiService = await probeAiService();

  const coreReady = mongodb.status === 'up' && redis.status === 'up';
  return {
    ready: coreReady,
    status: coreReady ? 'ready' : 'degraded',
    dependencies: {
      mongodb,
      redis,
      aiService,
    },
    timestamp: new Date().toISOString(),
  };
}
