import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import {
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
  formatCurrency,
  formatDate,
} from '../components/ui.jsx';

export default function FinancePage() {
  const { organization } = useAuth();
  const { notify } = useToast();
  const currency = organization?.currency || 'INR';

  const [kpis, setKpis] = useState({});
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadFinance = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sumRes, invRes] = await Promise.all([
        apiClient.get('/dashboard/summary'),
        apiClient.get('/invoices?limit=25'),
      ]);
      setKpis(sumRes.data.data?.kpis || {});
      setInvoices(invRes.data.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFinance();
  }, [loadFinance]);

  const handleDetectOverdue = async () => {
    try {
      const res = await apiClient.post('/invoices/detect-overdue');
      notify(`Overdue scan complete (${(res.data.data || []).length} overdue invoice(s))`, 'info');
      loadFinance();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div>
      <PageHeader
        title="Finance & Receivables"
        subtitle="Track billed revenue, open receivables, overdue accounts, and payment collections."
        actions={
          <>
            <button type="button" className="sp-btn sp-btn-secondary" onClick={handleDetectOverdue}>
              <AlertCircle size={15} />
              Scan Overdue Invoices
            </button>
            <Link to="/finance/invoices" className="sp-btn sp-btn-primary">Manage Invoices</Link>
            <Link to="/finance/payments" className="sp-btn sp-btn-secondary">Payments Ledger</Link>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={loadFinance} />

      <div className="sp-grid sp-grid-4" style={{ marginBottom: 20 }}>
        <div className="sp-card">
          <div className="sp-kpi-label">Total Billed / Revenue</div>
          <div className="sp-kpi-value">{formatCurrency(kpis.totalRevenue, currency)}</div>
        </div>
        <div className="sp-card">
          <div className="sp-kpi-label">Outstanding Receivables</div>
          <div className="sp-kpi-value">{formatCurrency(kpis.outstandingPayments, currency)}</div>
        </div>
        <div className="sp-card">
          <div className="sp-kpi-label">Overdue Invoices</div>
          <div className="sp-kpi-value">{kpis.overdueInvoicesCount ?? 0}</div>
        </div>
        <div className="sp-card">
          <div className="sp-kpi-label">Overdue Amount</div>
          <div className="sp-kpi-value">{formatCurrency(kpis.overdueInvoicesAmount, currency)}</div>
        </div>
      </div>

      <div className="sp-card sp-table-wrap">
        <h3 style={{ margin: '0 0 12px', fontSize: '1rem' }}>Recent Invoices</h3>
        <table className="sp-table">
          <thead>
            <tr>
              <th>Invoice #</th>
              <th>Customer</th>
              <th>Due Date</th>
              <th>Total</th>
              <th>Balance Due</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((inv) => (
              <tr key={inv._id}>
                <td className="sp-mono"><strong>{inv.invoiceNumber}</strong></td>
                <td>{inv.customerId?.companyName || '-'}</td>
                <td className="sp-muted">{formatDate(inv.dueDate)}</td>
                <td>{formatCurrency(inv.totalAmount, currency)}</td>
                <td><strong>{formatCurrency(inv.balanceDue, currency)}</strong></td>
                <td><StatusBadge status={inv.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
