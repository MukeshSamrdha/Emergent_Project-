import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as inventoryService from '../services/inventoryService.js';
import { adjustInventorySchema } from '../validators/catalogSchemas.js';

const router = Router();
router.use(requireAuth, requireTenantOrg);

router.get(
  '/',
  requirePermission(PERMISSIONS.INVENTORY_READ),
  asyncHandler(async (req, res) => {
    const { items, meta } = await inventoryService.listInventory(req.auth.organizationId, req.query);
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

router.get(
  '/low-stock',
  requirePermission(PERMISSIONS.INVENTORY_READ),
  asyncHandler(async (req, res) => {
    const items = await inventoryService.getLowStockProducts(req.auth.organizationId);
    res.status(200).json({ success: true, data: items, requestId: req.requestId });
  }),
);

router.get(
  '/:productId/ledger',
  requirePermission(PERMISSIONS.INVENTORY_READ),
  asyncHandler(async (req, res) => {
    const { items, meta } = await inventoryService.getProductLedger(
      req.auth.organizationId,
      req.params.productId,
      req.query,
    );
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

router.post(
  '/adjust',
  requirePermission(PERMISSIONS.INVENTORY_ADJUST),
  validate(adjustInventorySchema),
  asyncHandler(async (req, res) => {
    const data = await inventoryService.applyMovement({
      organizationId: req.auth.organizationId,
      productId: req.body.productId,
      warehouseCode: req.body.warehouseCode,
      type: req.body.type,
      quantity: req.body.quantity,
      referenceType: 'MANUAL',
      reason: req.body.reason,
      performedBy: req.auth.userId,
    });
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

export default router;
