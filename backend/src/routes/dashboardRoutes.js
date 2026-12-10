import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as dashboardService from '../services/dashboardService.js';

const router = Router();
router.use(requireAuth, requireTenantOrg, requirePermission(PERMISSIONS.DASHBOARD_READ));

router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const data = await dashboardService.getDashboardSummary(req.auth.organizationId, req.query);
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.get(
  '/sales-report',
  asyncHandler(async (req, res) => {
    const data = await dashboardService.getSalesReport(req.auth.organizationId, req.query);
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

export default router;
