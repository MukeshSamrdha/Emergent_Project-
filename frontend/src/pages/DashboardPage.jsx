import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Bot, RefreshCw } from 'lucide-react';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import {
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
  formatCurrency,
  formatDate,
} from '../components/ui.jsx';

export default function DashboardPage() {
  const { organization } = useAuth();
  const currency = organization?.currency || 'INR';

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [summary, setSummary] = useState(null);
  const [salesSeries, setSalesSeries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (from) params.from = from;
      if (to) params.to = to;
      const [sumRes, repRes] = await Promise.all([
        apiClient.get('/dashboard/summary', { params }),
        apiClient.get('/dashboard/sales-report', { params }),
      ]);
      setSummary(sumRes.data.data);
      setSalesSeries(repRes.data.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !summary) return <LoadingState label="Aggregating live business metrics..." />;

  const kpis = summary?.kpis || {};

  return (
    <div>
      <PageHeader
        title="Business Operations Dashboard"
        subtitle="Real-time metrics calculated from live inventory, orders, invoices, and agent executions."
        actions={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input type="date" className="sp-input" style={{ width: 150 }} value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
            <input type="date" className="sp-input" style={{ width: 150 }} value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
            <button type="button" className="sp-btn sp-btn-secondary" onClick={loadDashboard} disabled={loading}>
              <RefreshCw size={15} />
              Refresh
            </button>
            <Link to="/ai-assistant" className="sp-btn sp-btn-primary">
              <Bot size={15} />
              Ask AI Assistant
            </Link>
          </div>
        }
      />

      <ErrorBanner message={error} onRetry={loadDashboard} />

      <div className="sp-grid sp-grid-4" style={{ marginBottom: 20 }}>
        <div className="sp-card">
          <div className="sp-kpi-label">Total Revenue</div>
          <div className="sp-kpi-value">{formatCurrency(kpis.totalRevenue, currency)}</div>
          <div className="sp-muted">This month: {formatCurrency(kpis.monthlyRevenue, currency)}</div>
        </div>
        <div className="sp-card">
          <div className="sp-kpi-label">Orders</div>
          <div className="sp-kpi-value">{kpis.totalOrders ?? 0}</div>
          <div className="sp-muted">Pending: {kpis.pendingOrders ?? 0} · Completed: {kpis.completedOrders ?? 0}</div>
        </div>
        <div className="sp-card">
          <div className="sp-kpi-label">Inventory Valuation</div>
          <div className="sp-kpi-value">{formatCurrency(kpis.inventoryValuation, currency)}</div>
          <div className="sp-muted">Units: {kpis.totalUnitsOnHand ?? 0} · Low stock: {kpis.lowStockCount ?? 0}</div>
        </div>
        <div className="sp-card">
          <div className="sp-kpi-label">Receivables &amp; Approvals</div>
          <div className="sp-kpi-value">{formatCurrency(kpis.outstandingPayments, currency)}</div>
          <div className="sp-muted">
            Overdue: {kpis.overdueInvoicesCount ?? 0} · Pending AI Approvals: {kpis.pendingApprovalsCount ?? 0}
          </div>
        </div>
      </div>

      <div className="sp-grid sp-grid-2" style={{ marginBottom: 20 }}>
        <div className="sp-card">
          <h3 style={{ margin: '0 0 14px', fontSize: '1rem' }}>Revenue Trend</h3>
          {salesSeries.length === 0 ? (
            <p className="sp-muted">No orders recorded in selected date window.</p>
          ) : (
            <div style={{ width: '100%', height: 240 }}>
              <ResponsiveContainer>
                <AreaChart data={salesSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="_id" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip />
                  <Area type="monotone" dataKey="revenue" stroke="#2563eb" fill="#dbeafe" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="sp-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: '1rem' }}>AI Agent Insights</h3>
            <Link to="/approvals" className="sp-muted" style={{ color: '#2563eb', fontWeight: 600 }}>
              Open Approval Centre →
            </Link>
          </div>
          {(summary?.aiInsights || []).length === 0 ? (
            <p className="sp-muted">No AI executions logged yet. Launch the AI Assistant to analyze operations.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {summary.aiInsights.map((ins) => (
                <div key={ins.executionId} style={{ padding: 10, background: 'var(--bg-app)', borderRadius: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <strong style={{ fontSize: '0.84rem' }}>{ins.agentName}</strong>
                    <StatusBadge status={ins.status} />
                  </div>
                  <div className="sp-muted">{ins.summary || ins.taskDescription}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="sp-grid sp-grid-2" style={{ marginBottom: 20 }}>
        <div className="sp-card">
          <h3 style={{ margin: '0 0 12px', fontSize: '1rem' }}>Low-Stock Products</h3>
          <div className="sp-table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Product</th>
                  <th>Available</th>
                  <th>Threshold</th>
                </tr>
              </thead>
              <tbody>
                {(summary?.lowStockProducts || []).map((item) => (
                  <tr key={item.productId}>
                    <td className="sp-mono">{item.sku}</td>
                    <td>
                      <Link to={`/inventory/products/${item.productId}`} style={{ color: '#2563eb', fontWeight: 600 }}>
                        {item.name}
                      </Link>
                    </td>
                    <td>{item.availableQty}</td>
                    <td>{item.reorderThreshold + item.safetyStock}</td>
                  </tr>
                ))}
                {(summary?.lowStockProducts || []).length === 0 && (
                  <tr><td colSpan={4} className="sp-muted">All products are above reorder levels.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="sp-card">
          <h3 style={{ margin: '0 0 12px', fontSize: '1rem' }}>Top-Selling Products</h3>
          <div className="sp-table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Product</th>
                  <th>Units Sold</th>
                  <th>Revenue</th>
                </tr>
              </thead>
              <tbody>
                {(summary?.topSellingProducts || []).map((p) => (
                  <tr key={p._id}>
                    <td className="sp-mono">{p.sku}</td>
                    <td>{p.productName}</td>
                    <td>{p.totalUnitsSold}</td>
                    <td>{formatCurrency(p.totalSalesAmount, currency)}</td>
                  </tr>
                ))}
                {(summary?.topSellingProducts || []).length === 0 && (
                  <tr><td colSpan={4} className="sp-muted">No product sales recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="sp-grid sp-grid-2">
        <div className="sp-card">
          <h3 style={{ margin: '0 0 12px', fontSize: '1rem' }}>Supplier Performance</h3>
          <div className="sp-table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Reliability</th>
                  <th>Avg Lead Time</th>
                  <th>Orders</th>
                </tr>
              </thead>
              <tbody>
                {(summary?.supplierPerformance || []).map((s) => (
                  <tr key={s._id}>
                    <td>{s.companyName}</td>
                    <td>{s.reliabilityScore}%</td>
                    <td>{s.averageLeadTimeDays} days</td>
                    <td>{s.totalOrdersCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="sp-card">
          <h3 style={{ margin: '0 0 12px', fontSize: '1rem' }}>Recent Audit Activity</h3>
          <div className="sp-table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Actor</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {(summary?.recentActivities || []).map((a) => (
                  <tr key={a._id}>
                    <td className="sp-mono">{a.action}</td>
                    <td>{a.entityType}</td>
                    <td><StatusBadge status={a.actorType} /></td>
                    <td className="sp-muted">{formatDate(a.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
