import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as financeService from '../services/financeService.js';
import {
  manualPaymentSchema,
  createRazorpayOrderSchema,
  verifyRazorpaySchema,
} from '../validators/financeShipmentSchemas.js';

const router = Router();

// Unauthenticated webhook verified strictly via HMAC-SHA256 X-Razorpay-Signature over rawBody
router.post(
  '/webhooks/razorpay',
  asyncHandler(async (req, res) => {
    const signature = req.headers['x-razorpay-signature'];
    const rawBody = req.rawBody || JSON.stringify(req.body);
    const data = await financeService.handleRazorpayWebhook(rawBody, signature);
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.use(requireAuth, requireTenantOrg);

router.get(
  '/',
  requirePermission(PERMISSIONS.FINANCE_READ),
  asyncHandler(async (req, res) => {
    const { items, meta } = await financeService.listPayments(req.auth.organizationId, req.query);
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

router.post(
  '/manual',
  requirePermission(PERMISSIONS.PAYMENTS_VERIFY),
  validate(manualPaymentSchema),
  asyncHandler(async (req, res) => {
    const idempotencyKey = req.headers['idempotency-key']
      ? String(req.headers['idempotency-key'])
      : null;
    const data = await financeService.recordManualPayment(
      req.auth.organizationId,
      req.body,
      req.auth,
      idempotencyKey,
    );
    res.status(data.deduplicated ? 200 : 201).json({
      success: true,
      data,
      requestId: req.requestId,
    });
  }),
);

router.post(
  '/razorpay/create-order',
  requirePermission(PERMISSIONS.FINANCE_READ),
  validate(createRazorpayOrderSchema),
  asyncHandler(async (req, res) => {
    const data = await financeService.createRazorpayOrder(
      req.auth.organizationId,
      req.body.invoiceId,
      req.auth,
    );
    res.status(201).json({ success: true, data, requestId: req.requestId });
  }),
);

router.post(
  '/razorpay/verify',
  requirePermission(PERMISSIONS.FINANCE_READ),
  validate(verifyRazorpaySchema),
  asyncHandler(async (req, res) => {
    const data = await financeService.verifyRazorpayPayment(
      req.auth.organizationId,
      req.body,
      req.auth,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

export default router;
