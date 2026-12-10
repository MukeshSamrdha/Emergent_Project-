import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
  formatCurrency,
  formatDate,
} from '../components/ui.jsx';

export default function PaymentsPage() {
  const { organization } = useAuth();
  const currency = organization?.currency || 'INR';

  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/payments?limit=100');
      setPayments(res.data.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  return (
    <div>
      <PageHeader
        title="Payments Ledger"
        subtitle="Traceable record of all manual and Razorpay-verified payment transactions."
      />

      <ErrorBanner message={error} onRetry={loadPayments} />

      {loading ? (
        <LoadingState />
      ) : payments.length === 0 ? (
        <EmptyState title="No payments recorded" description="Record a payment from the Invoices page." />
      ) : (
        <div className="sp-card sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Invoice #</th>
                <th>Customer</th>
                <th>Method</th>
                <th>Reference / Provider ID</th>
                <th>Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p._id}>
                  <td className="sp-muted">{formatDate(p.paidAt || p.createdAt)}</td>
                  <td className="sp-mono">{p.invoiceId?.invoiceNumber || '-'}</td>
                  <td>{p.customerId?.companyName || '-'}</td>
                  <td>{p.method}</td>
                  <td className="sp-mono">{p.providerPaymentId || p.providerOrderId || p.referenceNumber || '-'}</td>
                  <td><strong>{formatCurrency(p.amount, currency)}</strong></td>
                  <td><StatusBadge status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
