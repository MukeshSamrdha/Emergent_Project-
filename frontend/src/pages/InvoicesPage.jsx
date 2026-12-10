import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
  formatCurrency,
  formatDate,
} from '../components/ui.jsx';

export default function InvoicesPage() {
  const { organization } = useAuth();
  const { notify } = useToast();
  const currency = organization?.currency || 'INR';

  const [invoices, setInvoices] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [payInvoice, setPayInvoice] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('BANK_TRANSFER');
  const [payRef, setPayRef] = useState('');
  const [rzpPreview, setRzpPreview] = useState(null);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/invoices', { params: { status: statusFilter || undefined, limit: 100 } });
      setInvoices(res.data.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post(
        '/payments/manual',
        {
          invoiceId: payInvoice._id,
          amount: Number(payAmount),
          method: payMethod,
          referenceNumber: payRef,
        },
        { headers: { 'Idempotency-Key': `ui_${payInvoice._id}_${Date.now()}` } },
      );
      notify('Payment captured and invoice balance updated', 'success');
      setPayInvoice(null);
      loadInvoices();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleCreateRazorpayOrder = async (invoiceId) => {
    try {
      const res = await apiClient.post('/payments/razorpay/create-order', { invoiceId });
      setRzpPreview(res.data.data);
      notify(`Razorpay order ${res.data.data.providerOrderId} initialized`, 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleSendReminder = async (invoiceId) => {
    try {
      await apiClient.post(`/invoices/${invoiceId}/remind`, {});
      notify('Payment reminder sent', 'success');
      loadInvoices();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Invoices"
        subtitle="Manage billing, payment reminders, Razorpay checkout orders, and balances."
      />

      <div className="sp-card" style={{ marginBottom: 16 }}>
        <select className="sp-select" style={{ maxWidth: 220 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Statuses</option>
          {['ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'VOID'].map((s) => (
            <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>
          ))}
        </select>
      </div>

      <ErrorBanner message={error} onRetry={loadInvoices} />

      {loading ? (
        <LoadingState />
      ) : invoices.length === 0 ? (
        <EmptyState title="No invoices found" description="Generate invoices from approved or delivered orders." />
      ) : (
        <div className="sp-card sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Order #</th>
                <th>Customer</th>
                <th>Due Date</th>
                <th>Total / Paid</th>
                <th>Balance Due</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv._id}>
                  <td className="sp-mono"><strong>{inv.invoiceNumber}</strong></td>
                  <td className="sp-mono">{inv.orderId?.orderNumber || '-'}</td>
                  <td>{inv.customerId?.companyName || '-'}</td>
                  <td className="sp-muted">{formatDate(inv.dueDate)}</td>
                  <td>{formatCurrency(inv.totalAmount, currency)} / {formatCurrency(inv.amountPaid, currency)}</td>
                  <td><strong>{formatCurrency(inv.balanceDue, currency)}</strong></td>
                  <td><StatusBadge status={inv.status} /></td>
                  <td>
                    {inv.balanceDue > 0 && inv.status !== 'VOID' && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="sp-btn sp-btn-sm sp-btn-primary"
                          onClick={() => {
                            setPayInvoice(inv);
                            setPayAmount(String(inv.balanceDue));
                            setPayRef('');
                          }}
                        >
                          Record Payment
                        </button>
                        <button
                          type="button"
                          className="sp-btn sp-btn-sm sp-btn-secondary"
                          onClick={() => handleCreateRazorpayOrder(inv._id)}
                        >
                          Razorpay Order
                        </button>
                        <button
                          type="button"
                          className="sp-btn sp-btn-sm sp-btn-secondary"
                          onClick={() => handleSendReminder(inv._id)}
                        >
                          Remind
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={Boolean(payInvoice)} title={`Record Payment — ${payInvoice?.invoiceNumber || ''}`} onClose={() => setPayInvoice(null)}>
        <form onSubmit={handleRecordPayment}>
          <div className="sp-field">
            <label className="sp-label">Amount (Max: {payInvoice?.balanceDue})</label>
            <input type="number" step="0.01" className="sp-input" required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
          </div>
          <div className="sp-field">
            <label className="sp-label">Method</label>
            <select className="sp-select" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CASH">Cash</option>
              <option value="CHEQUE">Cheque</option>
            </select>
          </div>
          <div className="sp-field">
            <label className="sp-label">Reference Number (UTR / Cheque #)</label>
            <input className="sp-input" value={payRef} onChange={(e) => setPayRef(e.target.value)} />
          </div>
          <button type="submit" className="sp-btn sp-btn-primary">Capture Payment</button>
        </form>
      </Modal>

      <Modal open={Boolean(rzpPreview)} title="Razorpay Test-Mode Order Created" onClose={() => setRzpPreview(null)}>
        {rzpPreview && (
          <div>
            <p className="sp-muted">Server-created Razorpay order payload (verified via HMAC when paid):</p>
            <pre className="sp-mono" style={{ background: 'var(--bg-subtle)', padding: 12, borderRadius: 8, overflowX: 'auto' }}>
              {JSON.stringify(rzpPreview, null, 2)}
            </pre>
          </div>
        )}
      </Modal>
    </div>
  );
}
