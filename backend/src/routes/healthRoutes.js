import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getLivenessReport, getReadinessReport } from '../services/healthService.js';

const router = Router();

router.get('/health', (_req, res) => {
  const data = getLivenessReport();
  res.status(200).json({
    success: true,
    data,
    requestId: _req.requestId,
  });
});

router.get(
  '/ready',
  asyncHandler(async (req, res) => {
    const report = await getReadinessReport();
    const statusCode = report.ready ? 200 : 503;
    res.status(statusCode).json({
      success: report.ready,
      data: report,
      requestId: req.requestId,
    });
  }),
);

export default router;
