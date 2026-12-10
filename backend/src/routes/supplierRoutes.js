import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as supplierService from '../services/supplierService.js';
import {
  supplierSchema,
  updateSupplierSchema,
  supplierProductSchema,
} from '../validators/catalogSchemas.js';

const router = Router();
router.use(requireAuth, requireTenantOrg);

router.get(
  '/compare',
  requirePermission(PERMISSIONS.SUPPLIERS_READ),
  asyncHandler(async (req, res) => {
    const data = await supplierService.compareSuppliersForProduct(
      req.auth.organizationId,
      req.query.productId,
      req.query.quantity,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.get(
  '/',
  requirePermission(PERMISSIONS.SUPPLIERS_READ),
  asyncHandler(async (req, res) => {
    const { items, meta } = await supplierService.listSuppliers(req.auth.organizationId, req.query);
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

router.post(
  '/',
  requirePermission(PERMISSIONS.SUPPLIERS_WRITE),
  validate(supplierSchema),
  asyncHandler(async (req, res) => {
    const data = await supplierService.createSupplier(req.auth.organizationId, req.body, req.auth);
    res.status(201).json({ success: true, data, requestId: req.requestId });
  }),
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.SUPPLIERS_READ),
  asyncHandler(async (req, res) => {
    const data = await supplierService.getSupplierById(req.auth.organizationId, req.params.id);
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.SUPPLIERS_WRITE),
  validate(updateSupplierSchema),
  asyncHandler(async (req, res) => {
    const data = await supplierService.updateSupplier(req.auth.organizationId, req.params.id, req.body);
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.post(
  '/:id/products',
  requirePermission(PERMISSIONS.SUPPLIERS_WRITE),
  validate(supplierProductSchema),
  asyncHandler(async (req, res) => {
    const data = await supplierService.upsertSupplierProduct(
      req.auth.organizationId,
      req.params.id,
      req.body,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

export default router;
