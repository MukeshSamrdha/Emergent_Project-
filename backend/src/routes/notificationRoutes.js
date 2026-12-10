import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as notificationService from '../services/notificationService.js';

const router = Router();
router.use(requireAuth, requireTenantOrg, requirePermission(PERMISSIONS.NOTIFICATIONS_READ));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { items, unreadCount, meta } = await notificationService.listNotifications(
      req.auth.organizationId,
      req.auth.userId,
      req.query,
    );
    res.status(200).json({
      success: true,
      data: items,
      meta: { ...meta, unreadCount },
      requestId: req.requestId,
    });
  }),
);

router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const data = await notificationService.markNotificationRead(
      req.auth.organizationId,
      req.auth.userId,
      req.params.id,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    const data = await notificationService.markAllNotificationsRead(
      req.auth.organizationId,
      req.auth.userId,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

export default router;
