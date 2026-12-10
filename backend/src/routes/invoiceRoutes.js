import { Router } from 'express';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requirePermission, requireTenantOrg } from '../middleware/auth.js';
import * as financeService from '../services/financeService.js';
import { createInvoiceSchema, sendReminderSchema } from '../validators/financeShipmentSchemas.js';

const router = Router();
router.use(requireAuth, requireTenantOrg);

router.get(
  '/',
  requirePermission(PERMISSIONS.FINANCE_READ),
  asyncHandler(async (req, res) => {
    const { items, meta } = await financeService.listInvoices(
      req.auth.organizationId,
      req.query,
      req.auth,
    );
    res.status(200).json({ success: true, data: items, meta, requestId: req.requestId });
  }),
);

router.post(
  '/detect-overdue',
  requirePermission(PERMISSIONS.FINANCE_WRITE),
  asyncHandler(async (req, res) => {
    const items = await financeService.detectOverdueInvoices(req.auth.organizationId);
    res.status(200).json({ success: true, data: items, requestId: req.requestId });
  }),
);

router.post(
  '/',
  requirePermission(PERMISSIONS.FINANCE_WRITE),
  validate(createInvoiceSchema),
  asyncHandler(async (req, res) => {
    const data = await financeService.createInvoiceFromOrder(
      req.auth.organizationId,
      req.body.orderId,
      { dueDate: req.body.dueDate },
      req.auth,
    );
    res.status(201).json({ success: true, data, requestId: req.requestId });
  }),
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.FINANCE_READ),
  asyncHandler(async (req, res) => {
    const data = await financeService.getInvoiceById(
      req.auth.organizationId,
      req.params.id,
      req.auth,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.post(
  '/:id/void',
  requirePermission(PERMISSIONS.FINANCE_WRITE),
  asyncHandler(async (req, res) => {
    const data = await financeService.voidInvoice(req.auth.organizationId, req.params.id, req.auth);
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

router.post(
  '/:id/remind',
  requirePermission(PERMISSIONS.FINANCE_WRITE),
  validate(sendReminderSchema),
  asyncHandler(async (req, res) => {
    const data = await financeService.sendPaymentReminder(
      req.auth.organizationId,
      req.params.id,
      req.body.message,
      req.auth,
    );
    res.status(200).json({ success: true, data, requestId: req.requestId });
  }),
);

export default router;
