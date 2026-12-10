import { Router } from 'express';
import Joi from 'joi';
import { ROLES } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import * as orgService from '../services/organizationService.js';

const router = Router();

router.use(requireAuth, requireRole(ROLES.SUPER_ADMIN));

router.get(
  '/organizations',
  asyncHandler(async (req, res) => {
    const { items, meta } = await orgService.listAllOrganizations(req.query);
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

router.patch(
  '/organizations/:id/status',
  validate(Joi.object({ status: Joi.string().valid('ACTIVE', 'SUSPENDED').required() })),
  asyncHandler(async (req, res) => {
    const org = await orgService.setOrganizationStatus(req.params.id, req.body.status, req.auth);
    res.status(200).json({ success: true, data: org, requestId: req.requestId });
  }),
);

export default router;
