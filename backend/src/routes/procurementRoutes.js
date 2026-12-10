import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as procurementService from '../services/procurementService.js';
import {
  createPurchaseOrderSchema,
  confirmPoSchema,
  receivePoSchema,
  rejectPoSchema,
} from '../validators/orderProcurementSchemas.js';

const router = Router();
router.use(requireAuth, requireTenantOrg);

router.get(
  '/recommendations',
  requirePermission(PERMISSIONS.PO_READ),
  asyncHandler(async (req, res) => {
    const items = await procurementService.getReplenishmentRecommendations(req.auth.organizationId);
    res.status(200).json({ success: true, data: items, requestId: req.requestId });
  }),
);

router.get(
  '/purchase-orders',
  requirePermission(PERMISSIONS.PO_READ),
  asyncHandler(async (req, res) => {
    const { items, meta } = await procurementService.listPurchaseOrders(
      req.auth.organizationId,
      req.query,
      req.auth,
    );
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

router.post(
  '/purchase-orders',
  requirePermission(PERMISSIONS.PO_CREATE),
  validate(createPurchaseOrderSchema),
  asyncHandler(async (req, res) => {
    const po = await procurementService.createPurchaseOrder(
      req.auth.organizationId,
      req.body,
      req.auth,
    );
    res.status(201).json({ success: true, data: po, requestId: req.requestId });
  }),
);

router.get(
  '/purchase-orders/:id',
  requirePermission(PERMISSIONS.PO_READ),
  asyncHandler(async (req, res) => {
    const po = await procurementService.getPurchaseOrderById(
      req.auth.organizationId,
      req.params.id,
      req.auth,
    );
    res.status(200).json({ success: true, data: po, requestId: req.requestId });
  }),
);

router.post(
  '/purchase-orders/:id/submit',
  requirePermission(PERMISSIONS.PO_CREATE),
  asyncHandler(async (req, res) => {
    const po = await procurementService.submitPurchaseOrder(
      req.auth.organizationId,
      req.params.id,
      req.auth,
    );
    res.status(200).json({ success: true, data: po, requestId: req.requestId });
  }),
);

router.post(
  '/purchase-orders/:id/approve',
  requirePermission(PERMISSIONS.PO_APPROVE),
  asyncHandler(async (req, res) => {
    const po = await procurementService.approvePurchaseOrder(
      req.auth.organizationId,
      req.params.id,
      req.auth,
    );
    res.status(200).json({ success: true, data: po, requestId: req.requestId });
  }),
);

router.post(
  '/purchase-orders/:id/reject',
  requirePermission(PERMISSIONS.PO_APPROVE),
  validate(rejectPoSchema),
  asyncHandler(async (req, res) => {
    const po = await procurementService.rejectPurchaseOrder(
      req.auth.organizationId,
      req.params.id,
      req.body.reason,
      req.auth,
    );
    res.status(200).json({ success: true, data: po, requestId: req.requestId });
  }),
);

router.post(
  '/purchase-orders/:id/confirm',
  requirePermission(PERMISSIONS.PO_CONFIRM),
  validate(confirmPoSchema),
  asyncHandler(async (req, res) => {
    const po = await procurementService.confirmPurchaseOrder(
      req.auth.organizationId,
      req.params.id,
      req.body,
      req.auth,
    );
    res.status(200).json({ success: true, data: po, requestId: req.requestId });
  }),
);

router.post(
  '/purchase-orders/:id/receive',
  requirePermission(PERMISSIONS.PO_RECEIVE),
  validate(receivePoSchema),
  asyncHandler(async (req, res) => {
    const po = await procurementService.receivePurchaseOrderGoods(
      req.auth.organizationId,
      req.params.id,
      req.body.items,
      req.auth,
    );
    res.status(200).json({ success: true, data: po, requestId: req.requestId });
  }),
);

export default router;
