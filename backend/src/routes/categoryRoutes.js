import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as productService from '../services/productService.js';
import { categorySchema } from '../validators/catalogSchemas.js';

const router = Router();
router.use(requireAuth, requireTenantOrg);

router.get(
  '/',
  requirePermission(PERMISSIONS.INVENTORY_READ),
  asyncHandler(async (req, res) => {
    const items = await productService.listCategories(req.auth.organizationId);
    res.status(200).json({ success: true, data: items, requestId: req.requestId });
  }),
);

router.post(
  '/',
  requirePermission(PERMISSIONS.INVENTORY_WRITE),
  validate(categorySchema),
  asyncHandler(async (req, res) => {
    const data = await productService.createCategory(req.auth.organizationId, req.body, req.auth);
    res.status(201).json({ success: true, data, requestId: req.requestId });
  }),
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.INVENTORY_WRITE),
  validate(categorySchema.fork(['name'], (s) => s.optional())),
  asyncHandler(async (req, res) => {
    const data = await productService.updateCategory(req.auth.organizationId, req.params.id, req.body);
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

export default router;
