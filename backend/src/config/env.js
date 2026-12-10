import dotenv from 'dotenv';
import Joi from 'joi';

dotenv.config();

const envSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().integer().min(1).max(65535).default(5000),
  MONGODB_URI: Joi.string().allow('').default('mongodb://localhost:27017/stockpilot?replicaSet=rs0'),
  REDIS_URL: Joi.string().allow('').default('redis://localhost:6379'),
  JWT_ACCESS_SECRET: Joi.string().min(16).default('dev-only-jwt-secret-change-before-prod'),
  JWT_ACCESS_EXPIRES_IN: Joi.string().default('15m'),
  JWT_REFRESH_EXPIRES_DAYS: Joi.number().integer().min(1).max(90).default(7),
  COOKIE_SECURE: Joi.boolean().truthy('true').falsy('false').default(false),
  CORS_ALLOWED_ORIGINS: Joi.string().default('http://localhost:5173,http://127.0.0.1:5173'),
  AI_SERVICE_URL: Joi.string().uri({ allowRelative: false }).default('http://localhost:8000'),
  INTERNAL_SERVICE_TOKEN: Joi.string().min(16).default('dev-internal-service-token-change-prod'),
  INTERNAL_HMAC_SECRET: Joi.string().min(16).default('dev-internal-hmac-secret-change-prod'),
  RAZORPAY_KEY_ID: Joi.string().allow('').default(''),
  RAZORPAY_KEY_SECRET: Joi.string().allow('').default(''),
  RAZORPAY_WEBHOOK_SECRET: Joi.string().allow('').default(''),
  APP_BASE_URL: Joi.string().uri().default('http://localhost:5173'),
  LOG_LEVEL: Joi.string().valid('fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent').default('info'),
}).unknown(true);

// Normalize Render hostport values (e.g., "stockpilot-ai-service:10000" -> "http://stockpilot-ai-service:10000")
const rawEnv = { ...process.env };
if (rawEnv.AI_SERVICE_URL && !/^https?:\/\//i.test(rawEnv.AI_SERVICE_URL)) {
  rawEnv.AI_SERVICE_URL = `http://${rawEnv.AI_SERVICE_URL}`;
}

const { value, error } = envSchema.validate(rawEnv, { abortEarly: false });

if (error) {
  throw new Error(`Backend environment validation failed: ${error.message}`);
}

// Fail fast in production if default dev secrets are still active
if (value.NODE_ENV === 'production') {
  const forbiddenDefaults = [
    value.JWT_ACCESS_SECRET.includes('dev-only'),
    value.INTERNAL_SERVICE_TOKEN.includes('dev-internal'),
    value.INTERNAL_HMAC_SECRET.includes('dev-internal'),
  ];
  if (forbiddenDefaults.some(Boolean)) {
    throw new Error('Production environment cannot use default development secrets.');
  }
}

export const env = {
  nodeEnv: value.NODE_ENV,
  port: value.PORT,
  mongodbUri: value.MONGODB_URI,
  redisUrl: value.REDIS_URL,
  jwtAccessSecret: value.JWT_ACCESS_SECRET,
  jwtAccessExpiresIn: value.JWT_ACCESS_EXPIRES_IN,
  jwtRefreshExpiresDays: value.JWT_REFRESH_EXPIRES_DAYS,
  cookieSecure: value.COOKIE_SECURE,
  corsAllowedOrigins: value.CORS_ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean),
  aiServiceUrl: value.AI_SERVICE_URL.replace(/\/+$/, ''),
  internalServiceToken: value.INTERNAL_SERVICE_TOKEN,
  internalHmacSecret: value.INTERNAL_HMAC_SECRET,
  razorpayKeyId: value.RAZORPAY_KEY_ID,
  razorpayKeySecret: value.RAZORPAY_KEY_SECRET,
  razorpayWebhookSecret: value.RAZORPAY_WEBHOOK_SECRET,
  appBaseUrl: value.APP_BASE_URL,
  logLevel: value.NODE_ENV === 'test' ? 'silent' : value.LOG_LEVEL,
};
