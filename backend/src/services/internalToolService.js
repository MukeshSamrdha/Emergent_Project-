import mongoose from 'mongoose';
import { hasPermission, PERMISSIONS } from '../constants/roles.js';
import { AgentToolCall } from '../models/AgentToolCall.js';
import { AgentExecution } from '../models/AgentExecution.js';
import { Order } from '../models/Order.js';
import { OrderItem } from '../models/OrderItem.js';
import { Customer } from '../models/Customer.js';
import { Invoice } from '../models/Invoice.js';
import { Shipment } from '../models/Shipment.js';
import { Supplier } from '../models/Supplier.js';
import { AppError } from '../utils/AppError.js';
import { assertObjectId, round2 } from '../utils/dbHelpers.js';
import * as productService from './productService.js';
import * as inventoryService from './inventoryService.js';
import * as orderService from './orderService.js';
import * as supplierService from './supplierService.js';
import * as procurementService from './procurementService.js';
import * as financeService from './financeService.js';
import * as dashboardService from './dashboardService.js';
import * as approvalService from './approvalService.js';

function sanitizeArgsForLog(args = {}) {
  const clone = { ...args };
  for (const key of ['password', 'token', 'secret']) {
    if (key in clone) clone[key] = '[REDACTED]';
  }
  return clone;
}

/**
 * Executes a controlled backend tool on behalf of an AI agent after verifying:
 * 1. Valid tenant organizationId & userId context
 * 2. User role still holds the required RBAC permission
 * 3. Tool call & outcome are logged to AgentToolCall
 */
export async function executeControlledTool({
  internalContext,
  executionId,
  agentName = 'SUPERVISOR_AGENT',
  toolName,
  requiredPermissions,
  args = {},
  handler,
}) {
  const { organizationId, userId, role } = internalContext || {};
  if (!organizationId || !userId || !role) {
    throw new AppError('Tenant and user context headers are required for tool execution', {
      statusCode: 400,
      code: 'TENANT_CONTEXT_REQUIRED',
    });
  }

  const orgId = assertObjectId(organizationId, 'organizationId');
  const usrId = assertObjectId(userId, 'userId');
  const execId = executionId ? assertObjectId(executionId, 'executionId') : null;
  const started = Date.now();

  const permitted = requiredPermissions.some((perm) => hasPermission(role, perm));
  if (!permitted) {
    if (execId) {
      await AgentToolCall.create({
        organizationId: orgId,
        executionId: execId,
        agentName,
        toolName,
        arguments: sanitizeArgsForLog(args),
        status: 'DENIED',
        durationMs: Date.now() - started,
        errorMessage: `Role ${role} lacks required permission (${requiredPermissions.join(' or ')})`,
      });
    }
    throw new AppError(`Role ${role} is not authorized to invoke tool ${toolName}`, {
      statusCode: 403,
      code: 'TOOL_PERMISSION_DENIED',
    });
  }

  try {
    const auth = { userId: usrId, organizationId: orgId, role };
    const result = await handler(orgId, auth, args);
    if (execId) {
      await AgentToolCall.create({
        organizationId: orgId,
        executionId: execId,
        agentName,
        toolName,
        arguments: sanitizeArgsForLog(args),
        resultSummary: Array.isArray(result)
          ? { count: result.length }
          : { keys: Object.keys(result || {}).slice(0, 8) },
        status: 'SUCCESS',
        durationMs: Date.now() - started,
      });
    }
    return result;
  } catch (err) {
    if (execId) {
      await AgentToolCall.create({
        organizationId: orgId,
        executionId: execId,
        agentName,
        toolName,
        arguments: sanitizeArgsForLog(args),
        status: 'ERROR',
        durationMs: Date.now() - started,
        errorMessage: err.message,
      });
    }
    throw err;
  }
}

export const toolHandlers = {
  async searchProducts(orgId, _auth, { query = '', limit = 15 }) {
    const { items } = await productService.listProducts(orgId, { search: query, limit });
    return items.map((p) => ({
      productId: String(p._id),
      sku: p.sku,
      name: p.name,
      unit: p.unit,
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
      taxRate: p.taxRate,
      reorderThreshold: p.reorderThreshold,
      safetyStock: p.safetyStock,
      stock: p.stock,
    }));
  },

  async queryInventory(orgId, _auth, { lowStockOnly = false, limit = 50 }) {
    const { items } = await inventoryService.listInventory(orgId, {
      lowStockOnly: lowStockOnly ? 'true' : 'false',
      limit,
    });
    return items;
  },

  async getLowStock(orgId) {
    return inventoryService.getLowStockProducts(orgId);
  },

  async getInventoryMovements(orgId, _auth, { productId, limit = 30 }) {
    const { items } = await inventoryService.getProductLedger(orgId, productId, { limit });
    return items;
  },

  async listOrders(orgId, auth, { status, limit = 20 }) {
    const { items } = await orderService.listOrders(orgId, { status, limit }, auth);
    return items;
  },

  async listCustomers(orgId, _auth, { search = '', limit = 20 }) {
    const { items } = await Customer.find({
      organizationId: orgId,
      ...(search ? { companyName: new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') } : {}),
    })
      .limit(Math.min(50, limit))
      .lean()
      .then((rows) => ({ items: rows }));
    return items;
  },

  async proposeOrderDraft(orgId, auth, { customerId, items, rawPromptText = '', notes = '', executionId = null, createApproval = true }) {
    const { order } = await orderService.createOrder(
      orgId,
      {
        customerId,
        items,
        source: 'AI_PARSED',
        rawPromptText,
        notes: notes || 'Prepared by Order Intelligence Agent',
        submitImmediately: false,
      },
      auth,
    );

    let approval = null;
    if (createApproval) {
      approval = await approvalService.createApprovalProposal({
        organizationId: orgId,
        actionType: 'CONFIRM_ORDER_DRAFT',
        title: `Confirm AI Order Draft ${order.orderNumber}`,
        summary: `Order draft ${order.orderNumber} with ${order.items.length} line item(s), total ${order.totalAmount}.`,
        reasoningFactors: [
          'Parsed SKU quantities from incoming order description',
          'Validated unit pricing and tax rules from tenant Product catalog',
        ],
        proposedPayload: { orderId: String(order._id), orderNumber: order.orderNumber, totalAmount: order.totalAmount },
        targetEntityType: 'Order',
        targetEntityId: order._id,
        agentExecutionId: executionId,
        requestedByUserId: auth.userId,
        requestedByAgent: 'ORDER_INTELLIGENCE_AGENT',
      });
    }

    return { order, approval };
  },

  async compareSuppliers(orgId, _auth, { productId, quantity = 1 }) {
    return supplierService.compareSuppliersForProduct(orgId, productId, quantity);
  },

  async proposePurchaseOrder(orgId, auth, { supplierId, items, reason = '', reasoningFactors = [], executionId = null }) {
    const po = await procurementService.createPurchaseOrder(
      orgId,
      {
        supplierId,
        items,
        notes: 'Draft generated by Procurement Agent',
        recommendationReason: reason,
        generatedByAgentExecutionId: executionId ? String(executionId) : null,
      },
      auth,
    );

    const approval = await approvalService.createApprovalProposal({
      organizationId: orgId,
      actionType: 'CREATE_PURCHASE_ORDER',
      title: `Approve PO ${po.poNumber} (${po.totalAmount})`,
      summary: reason || `Recommended Purchase Order ${po.poNumber} for supplier ${po.supplierId}.`,
      reasoningFactors: reasoningFactors.length
        ? reasoningFactors
        : ['Calculated shortfall vs reorder threshold', 'Ranked active suppliers by cost, reliability, and lead time'],
      proposedPayload: {
        purchaseOrderId: String(po._id),
        poNumber: po.poNumber,
        supplierId: String(po.supplierId),
        totalAmount: po.totalAmount,
        expectedDeliveryDate: po.expectedDeliveryDate,
        items: po.items.map((i) => ({ sku: i.sku, orderedQty: i.orderedQty, unitCost: i.unitCost })),
      },
      targetEntityType: 'PurchaseOrder',
      targetEntityId: po._id,
      agentExecutionId: executionId,
      requestedByUserId: auth.userId,
      requestedByAgent: 'PROCUREMENT_AGENT',
    });

    return { purchaseOrder: po, approval };
  },

  async getOverdueInvoices(orgId) {
    return financeService.detectOverdueInvoices(orgId);
  },

  async getReceivablesSummary(orgId) {
    const invoices = await Invoice.find({
      organizationId: new mongoose.Types.ObjectId(orgId),
      status: { $in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
    })
      .populate('customerId', 'companyName creditLimit')
      .lean();

    const totalOutstanding = round2(invoices.reduce((sum, i) => sum + i.balanceDue, 0));
    const overdueTotal = round2(
      invoices.filter((i) => i.status === 'OVERDUE').reduce((sum, i) => sum + i.balanceDue, 0),
    );
    return {
      openInvoicesCount: invoices.length,
      overdueCount: invoices.filter((i) => i.status === 'OVERDUE').length,
      totalOutstanding,
      overdueTotal,
      invoices: invoices.slice(0, 20),
    };
  },

  async proposePaymentReminder(orgId, auth, { invoiceId, message = '', executionId = null }) {
    const inv = await Invoice.findOne({ _id: assertObjectId(invoiceId, 'invoiceId'), organizationId: orgId })
      .populate('customerId', 'name companyName email')
      .lean();
    if (!inv) throw new AppError('Invoice not found', { statusCode: 404, code: 'NOT_FOUND' });

    const draftMessage =
      message ||
      `Dear ${inv.customerId?.name || 'Customer'}, invoice ${inv.invoiceNumber} has an overdue balance of ${inv.balanceDue}. Please arrange payment.`;

    const approval = await approvalService.createApprovalProposal({
      organizationId: orgId,
      actionType: 'SEND_PAYMENT_REMINDER',
      title: `Send Payment Reminder for ${inv.invoiceNumber}`,
      summary: `Send reminder to ${inv.customerId?.companyName || 'customer'} for balance ${inv.balanceDue}.`,
      reasoningFactors: [`Invoice status: ${inv.status}`, `Balance due: ${inv.balanceDue}`],
      proposedPayload: {
        invoiceId: String(inv._id),
        invoiceNumber: inv.invoiceNumber,
        balanceDue: inv.balanceDue,
        message: draftMessage,
      },
      targetEntityType: 'Invoice',
      targetEntityId: inv._id,
      agentExecutionId: executionId,
      requestedByUserId: auth.userId,
      requestedByAgent: 'FINANCE_AGENT',
    });

    return { approval };
  },

  async getSalesSummary(orgId, _auth, { from, to }) {
    return dashboardService.getDashboardSummary(orgId, { from, to });
  },

  async getSalesSeries(orgId, _auth, { productId, days = 90 }) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const match = { organizationId: new mongoose.Types.ObjectId(orgId), createdAt: { $gte: since } };
    if (productId) match.productId = assertObjectId(productId, 'productId');

    const rows = await OrderItem.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          quantity: { $sum: '$orderedQty' },
          revenue: { $sum: '$lineTotal' },
        },
      },
      { $sort: { _id: 1 } },
    ]);
    return rows.map((r) => ({ date: r._id, quantity: r.quantity, revenue: round2(r.revenue) }));
  },

  async getTopCustomers(orgId, _auth, { limit = 5 }) {
    const rows = await Order.aggregate([
      { $match: { organizationId: new mongoose.Types.ObjectId(orgId), status: { $ne: 'CANCELLED' } } },
      {
        $group: {
          _id: '$customerId',
          orderCount: { $sum: 1 },
          totalSpent: { $sum: '$totalAmount' },
        },
      },
      { $sort: { totalSpent: -1 } },
      { $limit: Math.min(20, limit) },
      {
        $lookup: {
          from: 'customers',
          localField: '_id',
          foreignField: '_id',
          as: 'customer',
        },
      },
      { $unwind: '$customer' },
      {
        $project: {
          customerId: '$_id',
          companyName: '$customer.companyName',
          name: '$customer.name',
          orderCount: 1,
          totalSpent: 1,
        },
      },
    ]);
    return rows;
  },

  async getSupplierPerformance(orgId) {
    return Supplier.find({ organizationId: orgId, status: 'ACTIVE' })
      .sort({ reliabilityScore: -1 })
      .select('companyName name reliabilityScore averageLeadTimeDays totalOrdersCount onTimeOrdersCount')
      .lean();
  },

  async getFulfilmentReadyOrders(orgId) {
    return Order.find({
      organizationId: orgId,
      status: { $in: ['APPROVED', 'PROCESSING', 'READY_FOR_DISPATCH'] },
    })
      .populate('customerId', 'companyName')
      .sort({ createdAt: 1 })
      .limit(25)
      .lean();
  },

  async getDelayedShipments(orgId) {
    return Shipment.find({
      organizationId: orgId,
      status: { $in: ['PENDING_DISPATCH', 'DISPATCHED', 'IN_TRANSIT', 'FAILED_DELIVERY'] },
      $or: [
        { status: 'FAILED_DELIVERY' },
        { estimatedDeliveryAt: { $lt: new Date() } },
      ],
    })
      .populate('orderId', 'orderNumber')
      .limit(25)
      .lean();
  },
};

export async function updateExecutionLog(organizationId, executionId, payload) {
  const execId = assertObjectId(executionId, 'executionId');
  const allowed = {};
  for (const field of ['supervisorRoute', 'agentName', 'status', 'tokenUsage', 'finalOutput', 'errorMessage']) {
    if (payload[field] !== undefined) allowed[field] = payload[field];
  }
  return AgentExecution.findOneAndUpdate(
    { _id: execId, organizationId },
    { $set: allowed },
    { new: true },
  ).lean();
}

// Keep PERMISSIONS reference explicit for route wiring
export { PERMISSIONS };
