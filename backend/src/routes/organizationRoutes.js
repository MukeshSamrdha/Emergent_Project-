import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as orgService from '../services/organizationService.js';
import { updateOrganizationSchema, onboardingSchema } from '../validators/authSchemas.js';

const router = Router();

router.use(requireAuth, requireTenantOrg);

router.get(
  '/current',
  requirePermission(PERMISSIONS.ORG_READ),
  asyncHandler(async (req, res) => {
    const org = await orgService.getCurrentOrganization(req.auth.organizationId);
    res.status(200).json({ success: true, data: org, requestId: req.requestId });
  }),
);

router.patch(
  '/current',
  requirePermission(PERMISSIONS.ORG_WRITE),
  validate(updateOrganizationSchema),
  asyncHandler(async (req, res) => {
    const org = await orgService.updateCurrentOrganization(req.auth.organizationId, req.body, req.auth);
    res.status(200).json({ success: true, data: org, requestId: req.requestId });
  }),
);

router.post(
  '/onboarding',
  requirePermission(PERMISSIONS.ORG_WRITE),
  validate(onboardingSchema),
  asyncHandler(async (req, res) => {
    const org = await orgService.completeOnboarding(req.auth.organizationId, req.body, req.auth);
    res.status(200).json({ success: true, data: org, requestId: req.requestId });
  }),
);

export default router;
