import mongoose from 'mongoose';
import { Order } from '../models/Order.js';
import { OrderItem } from '../models/OrderItem.js';
import { Inventory } from '../models/Inventory.js';
import { Invoice } from '../models/Invoice.js';
import { Supplier } from '../models/Supplier.js';
import { AuditLog } from '../models/AuditLog.js';
import { AgentExecution } from '../models/AgentExecution.js';
import { Approval } from '../models/Approval.js';
import { round2 } from '../utils/dbHelpers.js';
import { getLowStockProducts } from './inventoryService.js';

function buildDateFilter(from, to) {
  if (!from && !to) return null;
  const range = {};
  if (from) range.$gte = new Date(from);
  if (to) range.$lte = new Date(to);
  return range;
}

export async function getDashboardSummary(organizationId, { from, to } = {}) {
  const orgId = new mongoose.Types.ObjectId(organizationId);
  const dateRange = buildDateFilter(from, to);

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const orderMatch = { organizationId: orgId, status: { $ne: 'CANCELLED' } };
  if (dateRange) orderMatch.createdAt = dateRange;

  const [
    orderAgg,
    monthlyRevAgg,
    inventoryValAgg,
    lowStockItems,
    receivablesAgg,
    topProductsAgg,
    suppliers,
    recentActivities,
    recentExecutions,
    pendingApprovalsCount,
  ] = await Promise.all([
    Order.aggregate([
      { $match: orderMatch },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$totalAmount' },
          totalOrders: { $sum: 1 },
          pendingOrders: {
            $sum: {
              $cond: [
                { $in: ['$status', ['DRAFT', 'SUBMITTED', 'VALIDATED', 'APPROVED', 'PROCESSING', 'READY_FOR_DISPATCH', 'SHIPPED']] },
                1,
                0,
              ],
            },
          },
          completedOrders: {
            $sum: { $cond: [{ $eq: ['$status', 'DELIVERED'] }, 1, 0] },
          },
        },
      },
    ]),
    Order.aggregate([
      {
        $match: {
          organizationId: orgId,
          status: { $ne: 'CANCELLED' },
          createdAt: { $gte: monthStart },
        },
      },
      { $group: { _id: null, monthlyRevenue: { $sum: '$totalAmount' } } },
    ]),
    Inventory.aggregate([
      { $match: { organizationId: orgId } },
      {
        $lookup: {
          from: 'products',
          localField: 'productId',
          foreignField: '_id',
          as: 'product',
        },
      },
      { $unwind: '$product' },
      {
        $group: {
          _id: null,
          totalValuation: { $sum: { $multiply: ['$onHandQty', '$product.purchasePrice'] } },
          totalUnitsOnHand: { $sum: '$onHandQty' },
        },
      },
    ]),
    getLowStockProducts(organizationId),
    Invoice.aggregate([
      { $match: { organizationId: orgId, status: { $in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] } } },
      {
        $group: {
          _id: null,
          outstandingPayments: { $sum: '$balanceDue' },
          overdueCount: {
            $sum: { $cond: [{ $eq: ['$status', 'OVERDUE'] }, 1, 0] },
          },
          overdueAmount: {
            $sum: { $cond: [{ $eq: ['$status', 'OVERDUE'] }, '$balanceDue', 0] },
          },
        },
      },
    ]),
    OrderItem.aggregate([
      { $match: { organizationId: orgId } },
      {
        $group: {
          _id: '$productId',
          sku: { $first: '$sku' },
          productName: { $first: '$productName' },
          totalUnitsSold: { $sum: '$orderedQty' },
          totalSalesAmount: { $sum: '$lineTotal' },
        },
      },
      { $sort: { totalSalesAmount: -1 } },
      { $limit: 5 },
    ]),
    Supplier.find({ organizationId: orgId, status: 'ACTIVE' })
      .sort({ reliabilityScore: -1 })
      .limit(5)
      .select('companyName reliabilityScore averageLeadTimeDays totalOrdersCount')
      .lean(),
    AuditLog.find({ organizationId: orgId }).sort({ createdAt: -1 }).limit(10).lean(),
    AgentExecution.find({
      organizationId: orgId,
      status: { $in: ['COMPLETED', 'WAITING_FOR_APPROVAL'] },
    })
      .sort({ createdAt: -1 })
      .limit(5)
      .select('agentName taskDescription status createdAt approvalIds finalOutput.reply')
      .lean(),
    Approval.countDocuments({ organizationId: orgId, status: 'PENDING' }),
  ]);

  const orderStats = orderAgg[0] || {
    totalRevenue: 0,
    totalOrders: 0,
    pendingOrders: 0,
    completedOrders: 0,
  };
  const invStats = inventoryValAgg[0] || { totalValuation: 0, totalUnitsOnHand: 0 };
  const recStats = receivablesAgg[0] || {
    outstandingPayments: 0,
    overdueCount: 0,
    overdueAmount: 0,
  };

  return {
    kpis: {
      totalRevenue: round2(orderStats.totalRevenue),
      monthlyRevenue: round2(monthlyRevAgg[0]?.monthlyRevenue || 0),
      totalOrders: orderStats.totalOrders,
      pendingOrders: orderStats.pendingOrders,
      completedOrders: orderStats.completedOrders,
      inventoryValuation: round2(invStats.totalValuation),
      totalUnitsOnHand: invStats.totalUnitsOnHand,
      lowStockCount: lowStockItems.length,
      outstandingPayments: round2(recStats.outstandingPayments),
      overdueInvoicesCount: recStats.overdueCount,
      overdueInvoicesAmount: round2(recStats.overdueAmount),
      pendingApprovalsCount,
    },
    lowStockProducts: lowStockItems.slice(0, 10),
    topSellingProducts: topProductsAgg,
    supplierPerformance: suppliers,
    recentActivities,
    aiInsights: recentExecutions.map((ex) => ({
      executionId: String(ex._id),
      agentName: ex.agentName,
      taskDescription: ex.taskDescription,
      status: ex.status,
      summary: ex.finalOutput?.reply || '',
      createdAt: ex.createdAt,
    })),
  };
}

export async function getSalesReport(organizationId, { from, to } = {}) {
  const orgId = new mongoose.Types.ObjectId(organizationId);
  const match = { organizationId: orgId, status: { $ne: 'CANCELLED' } };
  const dateRange = buildDateFilter(from, to);
  if (dateRange) match.createdAt = dateRange;

  return Order.aggregate([
    { $match: match },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
        orderCount: { $sum: 1 },
        revenue: { $sum: '$totalAmount' },
        taxCollected: { $sum: '$taxAmount' },
      },
    },
    { $sort: { _id: 1 } },
  ]);
}
