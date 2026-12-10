import { Router } from 'express';
import Joi from 'joi';
import { PERMISSIONS } from '../constants/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { verifyInternalServiceAuth } from '../middleware/internalAuth.js';
import {
  executeControlledTool,
  toolHandlers,
  updateExecutionLog,
} from '../services/internalToolService.js';

const router = Router();
router.use(verifyInternalServiceAuth);

router.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      service: 'stockpilot-backend-internal',
      authenticated: true,
      context: req.internalContext,
    },
    requestId: req.requestId,
  });
});

function registerToolRoute(path, toolName, requiredPermissions, schema, handler) {
  router.post(
    path,
    validate(schema),
    asyncHandler(async (req, res) => {
      const { executionId, agentName, ...args } = req.body;
      const data = await executeControlledTool({
        internalContext: req.internalContext,
        executionId,
        agentName,
        toolName,
        requiredPermissions,
        args: { ...args, executionId },
        handler,
      });
      res.status(200).json({ success: true, data, requestId: req.requestId });
    }),
  );
}

const baseFields = {
  executionId: Joi.string().hex().length(24).allow(null, '').optional(),
  agentName: Joi.string().max(64).default('SUPERVISOR_AGENT'),
};

registerToolRoute(
  '/tools/products/search',
  'search_products',
  [PERMISSIONS.INVENTORY_READ, PERMISSIONS.ORDERS_CREATE],
  Joi.object({ ...baseFields, query: Joi.string().max(120).allow('').default(''), limit: Joi.number().integer().min(1).max(50).default(15) }),
  toolHandlers.searchProducts,
);

registerToolRoute(
  '/tools/inventory/query',
  'get_inventory',
  [PERMISSIONS.INVENTORY_READ],
  Joi.object({ ...baseFields, lowStockOnly: Joi.boolean().default(false), limit: Joi.number().integer().min(1).max(100).default(50) }),
  toolHandlers.queryInventory,
);

registerToolRoute(
  '/tools/inventory/low-stock',
  'get_low_stock_products',
  [PERMISSIONS.INVENTORY_READ],
  Joi.object({ ...baseFields }),
  toolHandlers.getLowStock,
);

registerToolRoute(
  '/tools/inventory/movements',
  'get_inventory_movements',
  [PERMISSIONS.INVENTORY_READ],
  Joi.object({ ...baseFields, productId: Joi.string().hex().length(24).required(), limit: Joi.number().integer().min(1).max(100).default(30) }),
  toolHandlers.getInventoryMovements,
);

registerToolRoute(
  '/tools/orders/list',
  'get_customer_orders',
  [PERMISSIONS.ORDERS_READ],
  Joi.object({ ...baseFields, status: Joi.string().max(40).optional(), limit: Joi.number().integer().min(1).max(50).default(20) }),
  toolHandlers.listOrders,
);

registerToolRoute(
  '/tools/customers/list',
  'list_customers',
  [PERMISSIONS.CUSTOMERS_READ, PERMISSIONS.ORDERS_READ],
  Joi.object({ ...baseFields, search: Joi.string().max(120).allow('').default(''), limit: Joi.number().integer().min(1).max(50).default(20) }),
  toolHandlers.listCustomers,
);

registerToolRoute(
  '/tools/orders/propose-draft',
  'propose_order_draft',
  [PERMISSIONS.ORDERS_CREATE, PERMISSIONS.AI_USE],
  Joi.object({
    ...baseFields,
    customerId: Joi.string().hex().length(24).required(),
    rawPromptText: Joi.string().max(2000).allow('').optional(),
    notes: Joi.string().max(500).allow('').optional(),
    createApproval: Joi.boolean().default(true),
    items: Joi.array()
      .items(Joi.object({ productId: Joi.string().hex().length(24).required(), quantity: Joi.number().integer().min(1).required() }))
      .min(1)
      .required(),
  }),
  toolHandlers.proposeOrderDraft,
);

registerToolRoute(
  '/tools/suppliers/compare',
  'compare_suppliers',
  [PERMISSIONS.SUPPLIERS_READ, PERMISSIONS.PO_READ],
  Joi.object({ ...baseFields, productId: Joi.string().hex().length(24).required(), quantity: Joi.number().integer().min(1).default(1) }),
  toolHandlers.compareSuppliers,
);

registerToolRoute(
  '/tools/procurement/propose-po',
  'propose_purchase_order_draft',
  [PERMISSIONS.PO_CREATE, PERMISSIONS.AI_USE],
  Joi.object({
    ...baseFields,
    supplierId: Joi.string().hex().length(24).required(),
    reason: Joi.string().max(500).allow('').optional(),
    reasoningFactors: Joi.array().items(Joi.string().max(300)).optional(),
    items: Joi.array()
      .items(Joi.object({ productId: Joi.string().hex().length(24).required(), quantity: Joi.number().integer().min(1).required(), unitCost: Joi.number().min(0).optional() }))
      .min(1)
      .required(),
  }),
  toolHandlers.proposePurchaseOrder,
);

registerToolRoute(
  '/tools/finance/overdue-invoices',
  'get_overdue_invoices',
  [PERMISSIONS.FINANCE_READ],
  Joi.object({ ...baseFields }),
  toolHandlers.getOverdueInvoices,
);

registerToolRoute(
  '/tools/finance/receivables-summary',
  'get_receivables_summary',
  [PERMISSIONS.FINANCE_READ],
  Joi.object({ ...baseFields }),
  toolHandlers.getReceivablesSummary,
);

registerToolRoute(
  '/tools/finance/propose-reminder',
  'propose_payment_reminder',
  [PERMISSIONS.FINANCE_WRITE, PERMISSIONS.AI_USE],
  Joi.object({ ...baseFields, invoiceId: Joi.string().hex().length(24).required(), message: Joi.string().max(1000).allow('').optional() }),
  toolHandlers.proposePaymentReminder,
);

registerToolRoute(
  '/tools/analytics/sales-summary',
  'get_sales_analytics',
  [PERMISSIONS.DASHBOARD_READ],
  Joi.object({ ...baseFields, from: Joi.string().optional(), to: Joi.string().optional() }),
  toolHandlers.getSalesSummary,
);

registerToolRoute(
  '/tools/analytics/sales-series',
  'get_sales_series',
  [PERMISSIONS.DASHBOARD_READ],
  Joi.object({ ...baseFields, productId: Joi.string().hex().length(24).optional(), days: Joi.number().integer().min(7).max(365).default(90) }),
  toolHandlers.getSalesSeries,
);

registerToolRoute(
  '/tools/analytics/top-customers',
  'get_top_customers',
  [PERMISSIONS.DASHBOARD_READ],
  Joi.object({ ...baseFields, limit: Joi.number().integer().min(1).max(20).default(5) }),
  toolHandlers.getTopCustomers,
);

registerToolRoute(
  '/tools/analytics/supplier-performance',
  'get_supplier_performance',
  [PERMISSIONS.DASHBOARD_READ, PERMISSIONS.SUPPLIERS_READ],
  Joi.object({ ...baseFields }),
  toolHandlers.getSupplierPerformance,
);

registerToolRoute(
  '/tools/fulfilment/ready-orders',
  'get_fulfilment_ready_orders',
  [PERMISSIONS.SHIPMENTS_READ, PERMISSIONS.ORDERS_READ],
  Joi.object({ ...baseFields }),
  toolHandlers.getFulfilmentReadyOrders,
);

registerToolRoute(
  '/tools/fulfilment/delayed-shipments',
  'get_delayed_shipments',
  [PERMISSIONS.SHIPMENTS_READ],
  Joi.object({ ...baseFields }),
  toolHandlers.getDelayedShipments,
);

router.post(
  '/executions/:executionId/log',
  validate(
    Joi.object({
      supervisorRoute: Joi.array().items(Joi.string()).optional(),
      agentName: Joi.string().optional(),
      status: Joi.string().optional(),
      tokenUsage: Joi.object().optional(),
      finalOutput: Joi.any().optional(),
      errorMessage: Joi.string().allow(null, '').optional(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const updated = await updateExecutionLog(
      req.internalContext.organizationId,
      req.params.executionId,
      req.body,
    );
    res.status(200).json({ success: true, data: updated, requestId: req.requestId });
  }),
);

export default router;
