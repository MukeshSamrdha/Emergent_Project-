import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as shipmentService from '../services/shipmentService.js';
import {
  createShipmentSchema,
  updateShipmentStatusSchema,
} from '../validators/financeShipmentSchemas.js';

const router = Router();
router.use(requireAuth, requireTenantOrg);

router.get(
  '/',
  requirePermission(PERMISSIONS.SHIPMENTS_READ),
  asyncHandler(async (req, res) => {
    const { items, meta } = await shipmentService.listShipments(
      req.auth.organizationId,
      req.query,
      req.auth,
    );
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

router.post(
  '/',
  requirePermission(PERMISSIONS.SHIPMENTS_MANAGE),
  validate(createShipmentSchema),
  asyncHandler(async (req, res) => {
    const data = await shipmentService.createShipment(req.auth.organizationId, req.body, req.auth);
    res.status(201).json({ success: true, data, requestId: req.requestId });
  }),
);

router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.SHIPMENTS_MANAGE),
  validate(updateShipmentStatusSchema),
  asyncHandler(async (req, res) => {
    const data = await shipmentService.updateShipmentStatus(
      req.auth.organizationId,
      req.params.id,
      req.body,
      req.auth,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

export default router;
