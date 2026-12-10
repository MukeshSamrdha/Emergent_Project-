import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as userService from '../services/userService.js';
import {
  inviteUserSchema,
  acceptInviteSchema,
  updateUserRoleSchema,
  updateUserStatusSchema,
  updateProfileSchema,
} from '../validators/authSchemas.js';

const router = Router();

// Public invite acceptance
router.post(
  '/accept-invite',
  validate(acceptInviteSchema),
  asyncHandler(async (req, res) => {
    const user = await userService.acceptInvite(req.body);
    res.status(200).json({ success: true, data: { user }, requestId: req.requestId });
  }),
);

router.use(requireAuth);

router.patch(
  '/me/profile',
  validate(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const user = await userService.updateMyProfile(req.auth.userId, req.body);
    res.status(200).json({ success: true, data: { user }, requestId: req.requestId });
  }),
);

router.use(requireTenantOrg);

router.get(
  '/',
  requirePermission(PERMISSIONS.USERS_READ),
  asyncHandler(async (req, res) => {
    const { items, meta } = await userService.listOrganizationUsers(req.auth.organizationId, req.query);
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

router.post(
  '/invite',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  validate(inviteUserSchema),
  asyncHandler(async (req, res) => {
    const data = await userService.inviteUser(req.auth.organizationId, req.body, req.auth);
    res.status(201).json({ success: true, data, requestId: req.requestId });
  }),
);

router.patch(
  '/:id/role',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  validate(updateUserRoleSchema),
  asyncHandler(async (req, res) => {
    const user = await userService.updateUserRole(
      req.auth.organizationId,
      req.params.id,
      req.body.role,
      req.auth,
    );
    res.status(200).json({ success: true, data: { user }, requestId: req.requestId });
  }),
);

router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  validate(updateUserStatusSchema),
  asyncHandler(async (req, res) => {
    const user = await userService.updateUserStatus(
      req.auth.organizationId,
      req.params.id,
      req.body.status,
      req.auth,
    );
    res.status(200).json({ success: true, data: { user }, requestId: req.requestId });
  }),
);

export default router;
