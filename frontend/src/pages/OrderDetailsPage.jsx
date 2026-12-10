import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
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

const NEXT_TRANSITIONS = {
  DRAFT: ['SUBMITTED', 'CANCELLED'],
  SUBMITTED: ['VALIDATED', 'CANCELLED'],
  VALIDATED: ['APPROVED', 'CANCELLED'],
  APPROVED: ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['READY_FOR_DISPATCH', 'CANCELLED'],
  READY_FOR_DISPATCH: ['CANCELLED'],
  DELIVERED: ['RETURNED'],
};

export default function OrderDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { organization } = useAuth();
  const { notify } = useToast();
  const currency = organization?.currency || 'INR';

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get(`/orders/${id}`);
      setOrder(res.data.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  const handleTransition = async (targetStatus) => {
    try {
      await apiClient.patch(`/orders/${id}/status`, { targetStatus });
      notify(`Order moved to ${targetStatus}`, 'success');
      loadOrder();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleGenerateInvoice = async () => {
    try {
      await apiClient.post('/invoices', { orderId: id });
      notify('Invoice generated!', 'success');
      navigate('/finance/invoices');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleDispatchShipment = async () => {
    try {
      await apiClient.post('/shipments', { orderId: id, dispatchImmediately: true });
      notify('Shipment created and dispatched!', 'success');
      loadOrder();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  if (loading) return <LoadingState />;
  if (error) return <ErrorBanner message={error} onRetry={loadOrder} />;
  if (!order) return null;

  const allowedNext = NEXT_TRANSITIONS[order.status] || [];
  const canInvoice = ['APPROVED', 'PROCESSING', 'READY_FOR_DISPATCH', 'SHIPPED', 'DELIVERED'].includes(order.status);
  const canDispatch = ['APPROVED', 'PROCESSING', 'READY_FOR_DISPATCH'].includes(order.status);

  return (
    <div>
      <PageHeader
        title={`Order ${order.orderNumber}`}
        subtitle={`Customer: ${order.customerId?.companyName || '-'} · Created ${formatDate(order.createdAt)}`}
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {allowedNext.map((st) => (
              <button
                key={st}
                type="button"
                className={`sp-btn sp-btn-sm ${st === 'CANCELLED' ? 'sp-btn-danger' : 'sp-btn-primary'}`}
                onClick={() => handleTransition(st)}
              >
                Mark {st.replaceAll('_', ' ')}
              </button>
            ))}
            {canDispatch && (
              <button type="button" className="sp-btn sp-btn-sm sp-btn-success" onClick={handleDispatchShipment}>
                Dispatch Shipment
              </button>
            )}
            {canInvoice && (
              <button type="button" className="sp-btn sp-btn-sm sp-btn-secondary" onClick={handleGenerateInvoice}>
                Generate Invoice
              </button>
            )}
          </div>
        }
      />

      <div className="sp-grid sp-grid-4" style={{ marginBottom: 20 }}>
        <div className="sp-card">
          <div className="sp-kpi-label">Status</div>
          <StatusBadge status={order.status} />
        </div>
        <div className="sp-card">
          <div className="sp-kpi-label">Subtotal</div>
          <div className="sp-kpi-value">{formatCurrency(order.subtotal, currency)}</div>
        </div>
        <div className="sp-card">
          <div className="sp-kpi-label">Tax</div>
          <div className="sp-kpi-value">{formatCurrency(order.taxAmount, currency)}</div>
        </div>
        <div className="sp-card">
          <div className="sp-kpi-label">Total Amount</div>
          <div className="sp-kpi-value">{formatCurrency(order.totalAmount, currency)}</div>
        </div>
      </div>

      <div className="sp-card" style={{ marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 12px' }}>Order Line Items</h3>
        <div className="sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Product</th>
                <th>Ordered</th>
                <th>Reserved</th>
                <th>Fulfilled</th>
                <th>Unit Price</th>
                <th>Line Total</th>
              </tr>
            </thead>
            <tbody>
              {(order.items || []).map((item) => (
                <tr key={item._id}>
                  <td className="sp-mono">{item.sku}</td>
                  <td>{item.productName}</td>
                  <td>{item.orderedQty}</td>
                  <td>{item.reservedQty}</td>
                  <td>{item.fulfilledQty}</td>
                  <td>{formatCurrency(item.unitPrice, currency)}</td>
                  <td><strong>{formatCurrency(item.lineTotal, currency)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="sp-card">
        <h3 style={{ margin: '0 0 12px' }}>Status History</h3>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {(order.statusHistory || []).map((h, idx) => (
            <li key={idx} style={{ marginBottom: 6 }}>
              <StatusBadge status={h.status} /> <span className="sp-muted">{formatDate(h.changedAt)} — {h.reason}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
