import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as orderService from '../services/orderService.js';
import { createOrderSchema, transitionOrderSchema } from '../validators/orderProcurementSchemas.js';

const router = Router();
router.use(requireAuth, requireTenantOrg);

router.get(
  '/',
  requirePermission(PERMISSIONS.ORDERS_READ),
  asyncHandler(async (req, res) => {
    const { items, meta } = await orderService.listOrders(
      req.auth.organizationId,
      req.query,
      req.auth,
    );
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

router.post(
  '/',
  requirePermission(PERMISSIONS.ORDERS_CREATE),
  validate(createOrderSchema),
  asyncHandler(async (req, res) => {
    const idempotencyKey = req.headers['idempotency-key']
      ? String(req.headers['idempotency-key'])
      : null;
    const { order, idempotentReplay } = await orderService.createOrder(
      req.auth.organizationId,
      req.body,
      req.auth,
      idempotencyKey,
    );
    res.status(idempotentReplay ? 200 : 201).json({
      success: true,
      data: order,
      meta: idempotentReplay ? { idempotentReplay: true } : undefined,
      requestId: req.requestId,
    });
  }),
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.ORDERS_READ),
  asyncHandler(async (req, res) => {
    const order = await orderService.getOrderById(
      req.auth.organizationId,
      req.params.id,
      req.auth,
    );
    res.status(200).json({ success: true, data: order, requestId: req.requestId });
  }),
);

router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.ORDERS_MANAGE),
  validate(transitionOrderSchema),
  asyncHandler(async (req, res) => {
    const order = await orderService.transitionOrderStatus(
      req.auth.organizationId,
      req.params.id,
      req.body,
      req.auth,
    );
    res.status(200).json({ success: true, data: order, requestId: req.requestId });
  }),
);

export default router;
