import { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download } from 'lucide-react';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { ErrorBanner, LoadingState, PageHeader, formatCurrency } from '../components/ui.jsx';

export default function ReportsPage() {
  const { organization } = useAuth();
  const currency = organization?.currency || 'INR';

  const [sales, setSales] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [repRes, sumRes] = await Promise.all([
        apiClient.get('/dashboard/sales-report'),
        apiClient.get('/dashboard/summary'),
      ]);
      setSales(repRes.data.data || []);
      setSummary(sumRes.data.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const exportCsv = () => {
    const header = 'Date,Orders,Revenue,TaxCollected\n';
    const rows = sales.map((r) => `${r._id},${r.orderCount},${r.revenue},${r.taxCollected}`).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'stockpilot-sales-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <LoadingState />;

  return (
    <div>
      <PageHeader
        title="Reports & Analytics"
        subtitle="Live operational reports aggregated directly from orders, inventory valuations, and supplier reliability."
        actions={
          <button type="button" className="sp-btn sp-btn-secondary" onClick={exportCsv} disabled={sales.length === 0}>
            <Download size={15} />
            Export Sales CSV
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={loadReports} />

      <div className="sp-card" style={{ marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 14px', fontSize: '1rem' }}>Daily Sales Revenue</h3>
        {sales.length === 0 ? (
          <p className="sp-muted">No sales data available yet.</p>
        ) : (
          <div style={{ width: '100%', height: 280 }}>
            <ResponsiveContainer>
              <BarChart data={sales}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="_id" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Bar dataKey="revenue" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="sp-card sp-table-wrap">
        <h3 style={{ margin: '0 0 12px', fontSize: '1rem' }}>Top-Selling SKU Breakdown</h3>
        <table className="sp-table">
          <thead>
            <tr>
              <th>SKU</th>
              <th>Product</th>
              <th>Units Sold</th>
              <th>Total Revenue</th>
            </tr>
          </thead>
          <tbody>
            {(summary?.topSellingProducts || []).map((p) => (
              <tr key={p._id}>
                <td className="sp-mono">{p.sku}</td>
                <td>{p.productName}</td>
                <td>{p.totalUnitsSold}</td>
                <td><strong>{formatCurrency(p.totalSalesAmount, currency)}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
