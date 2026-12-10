import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as productService from '../services/productService.js';
import { createProductSchema, updateProductSchema } from '../validators/catalogSchemas.js';

const router = Router();
router.use(requireAuth, requireTenantOrg);

router.get(
  '/',
  requirePermission(PERMISSIONS.INVENTORY_READ),
  asyncHandler(async (req, res) => {
    const { items, meta } = await productService.listProducts(req.auth.organizationId, req.query);
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

router.post(
  '/',
  requirePermission(PERMISSIONS.INVENTORY_WRITE),
  validate(createProductSchema),
  asyncHandler(async (req, res) => {
    const data = await productService.createProduct(req.auth.organizationId, req.body, req.auth);
    res.status(201).json({ success: true, data, requestId: req.requestId });
  }),
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.INVENTORY_READ),
  asyncHandler(async (req, res) => {
    const data = await productService.getProductById(req.auth.organizationId, req.params.id);
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.INVENTORY_WRITE),
  validate(updateProductSchema),
  asyncHandler(async (req, res) => {
    const data = await productService.updateProduct(
      req.auth.organizationId,
      req.params.id,
      req.body,
      req.auth,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.delete(
  '/:id',
  requirePermission(PERMISSIONS.INVENTORY_WRITE),
  asyncHandler(async (req, res) => {
    const data = await productService.deleteProduct(req.auth.organizationId, req.params.id, req.auth);
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

export default router;
