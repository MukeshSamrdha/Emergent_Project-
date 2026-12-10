import { Router } from 'express';
import Joi from 'joi';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as approvalService from '../services/approvalService.js';

const router = Router();
router.use(requireAuth, requireTenantOrg, requirePermission(PERMISSIONS.APPROVALS_REVIEW));

const reviewSchema = Joi.object({
  reviewNotes: Joi.string().max(500).allow('').optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { items, meta } = await approvalService.listApprovals(req.auth.organizationId, req.query);
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const data = await approvalService.getApprovalById(req.auth.organizationId, req.params.id);
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.post(
  '/:id/approve',
  validate(reviewSchema),
  asyncHandler(async (req, res) => {
    const data = await approvalService.approveRequest(
      req.auth.organizationId,
      req.params.id,
      req.body,
      req.auth,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.post(
  '/:id/reject',
  validate(reviewSchema),
  asyncHandler(async (req, res) => {
    const data = await approvalService.rejectRequest(
      req.auth.organizationId,
      req.params.id,
      req.body,
      req.auth,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

export default router;
