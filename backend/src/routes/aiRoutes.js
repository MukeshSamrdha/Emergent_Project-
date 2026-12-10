import { Router } from 'express';
import Joi from 'joi';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as aiGatewayService from '../services/aiGatewayService.js';

const router = Router();
router.use(requireAuth, requireTenantOrg, requirePermission(PERMISSIONS.AI_USE));

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.nodeEnv === 'test' ? 200 : 20,
  standardHeaders: true,
  legacyHeaders: false,
});

router.get(
  '/conversations',
  asyncHandler(async (req, res) => {
    const items = await aiGatewayService.listConversations(req.auth.organizationId, req.auth.userId);
    res.status(200).json({ success: true, data: items, requestId: req.requestId });
  }),
);

router.post(
  '/conversations',
  validate(Joi.object({ title: Joi.string().max(160).optional() })),
  asyncHandler(async (req, res) => {
    const data = await aiGatewayService.createConversation(
      req.auth.organizationId,
      req.auth.userId,
      req.body.title,
    );
    res.status(201).json({ success: true, data, requestId: req.requestId });
  }),
);

router.get(
  '/conversations/:id',
  asyncHandler(async (req, res) => {
    const data = await aiGatewayService.getConversationById(
      req.auth.organizationId,
      req.auth.userId,
      req.params.id,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.post(
  '/conversations/:id/messages',
  aiLimiter,
  validate(
    Joi.object({
      message: Joi.string().min(1).max(2000).required(),
      mode: Joi.string().valid('CHAT', 'ORDER_PARSE').default('CHAT'),
      customerId: Joi.string().hex().length(24).allow(null, '').optional(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const data = await aiGatewayService.sendMessage(
      req.auth.organizationId,
      req.params.id,
      req.body,
      req.auth,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.post(
  '/orders/parse',
  aiLimiter,
  validate(
    Joi.object({
      text: Joi.string().min(3).max(2000).required(),
      customerId: Joi.string().hex().length(24).allow(null, '').optional(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const data = await aiGatewayService.parseOrderAndAnalyze(
      req.auth.organizationId,
      req.body,
      req.auth,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.get(
  '/executions',
  asyncHandler(async (req, res) => {
    const { items, meta } = await aiGatewayService.listExecutions(req.auth.organizationId, req.query);
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

router.get(
  '/executions/:id',
  asyncHandler(async (req, res) => {
    const data = await aiGatewayService.getExecutionDetails(req.auth.organizationId, req.params.id);
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.get(
  '/forecasts/demand',
  asyncHandler(async (req, res) => {
    const data = await aiGatewayService.forecastProductDemand(
      req.auth.organizationId,
      req.query.productId,
      req.query.horizonDays,
      req.auth,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

export default router;
