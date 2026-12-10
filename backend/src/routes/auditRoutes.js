import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import { listAuditLogs } from '../services/auditService.js';

const router = Router();

router.use(requireAuth, requireTenantOrg, requirePermission(PERMISSIONS.AUDIT_READ));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { items, meta } = await listAuditLogs(req.auth.organizationId, req.query);
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

export default router;
