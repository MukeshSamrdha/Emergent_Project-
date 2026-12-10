import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as customerService from '../services/customerService.js';
import { customerSchema, updateCustomerSchema } from '../validators/catalogSchemas.js';

const router = Router();
router.use(requireAuth, requireTenantOrg);

router.get(
  '/',
  requirePermission(PERMISSIONS.CUSTOMERS_READ),
  asyncHandler(async (req, res) => {
    const { items, meta } = await customerService.listCustomers(req.auth.organizationId, req.query);
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

router.post(
  '/',
  requirePermission(PERMISSIONS.CUSTOMERS_WRITE),
  validate(customerSchema),
  asyncHandler(async (req, res) => {
    const data = await customerService.createCustomer(req.auth.organizationId, req.body, req.auth);
    res.status(201).json({ success: true, data, requestId: req.requestId });
  }),
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.CUSTOMERS_READ),
  asyncHandler(async (req, res) => {
    const data = await customerService.getCustomerById(req.auth.organizationId, req.params.id);
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.CUSTOMERS_WRITE),
  validate(updateCustomerSchema),
  asyncHandler(async (req, res) => {
    const data = await customerService.updateCustomer(
      req.auth.organizationId,
      req.params.id,
      req.body,
      req.auth,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

export default router;
