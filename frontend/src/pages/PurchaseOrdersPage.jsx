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

export default function PurchaseOrdersPage() {
  const { organization } = useAuth();
  const { notify } = useToast();
  const currency = organization?.currency || 'INR';

  const [pos, setPos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [receivePo, setReceivePo] = useState(null);
  const [receiveQuantities, setReceiveQuantities] = useState({});

  const loadPos = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/procurement/purchase-orders?limit=100');
      setPos(res.data.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPos();
  }, [loadPos]);

  const runAction = async (poId, action) => {
    try {
      await apiClient.post(`/procurement/purchase-orders/${poId}/${action}`, {});
      notify(`Purchase Order ${action} succeeded`, 'success');
      loadPos();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const openReceiveModal = async (poId) => {
    try {
      const res = await apiClient.get(`/procurement/purchase-orders/${poId}`);
      const detail = res.data.data;
      const initial = {};
      for (const item of detail.items || []) {
        const rem = item.orderedQty - item.receivedQty;
        if (rem > 0) initial[item.productId] = rem;
      }
      setReceiveQuantities(initial);
      setReceivePo(detail);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleReceiveSubmit = async (e) => {
    e.preventDefault();
    const items = Object.entries(receiveQuantities)
      .map(([productId, quantity]) => ({ productId, quantity: Number(quantity) }))
      .filter((i) => i.quantity > 0);
    if (items.length === 0) return;

    try {
      await apiClient.post(`/procurement/purchase-orders/${receivePo._id}/receive`, { items });
      notify('Goods received and inventory ledger updated!', 'success');
      setReceivePo(null);
      loadPos();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Purchase Orders"
        subtitle="Submit, approve, confirm, and receive full or partial goods into inventory."
      />

      <ErrorBanner message={error} onRetry={loadPos} />

      {loading ? (
        <LoadingState />
      ) : pos.length === 0 ? (
        <EmptyState title="No purchase orders" description="Generate a PO from Procurement Recommendations or AI Assistant." />
      ) : (
        <div className="sp-card sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>PO #</th>
                <th>Supplier</th>
                <th>Total</th>
                <th>Expected</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {pos.map((po) => (
                <tr key={po._id}>
                  <td className="sp-mono"><strong>{po.poNumber}</strong></td>
                  <td>{po.supplierId?.companyName || '-'}</td>
                  <td>{formatCurrency(po.totalAmount, currency)}</td>
                  <td className="sp-muted">{formatDate(po.expectedDeliveryDate)}</td>
                  <td><StatusBadge status={po.status} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {po.status === 'DRAFT' && (
                        <button type="button" className="sp-btn sp-btn-sm sp-btn-secondary" onClick={() => runAction(po._id, 'submit')}>
                          Submit
                        </button>
                      )}
                      {['DRAFT', 'PENDING_APPROVAL'].includes(po.status) && (
                        <button type="button" className="sp-btn sp-btn-sm sp-btn-primary" onClick={() => runAction(po._id, 'approve')}>
                          Approve
                        </button>
                      )}
                      {['APPROVED', 'ORDERED'].includes(po.status) && (
                        <button type="button" className="sp-btn sp-btn-sm sp-btn-secondary" onClick={() => runAction(po._id, 'confirm')}>
                          Confirm
                        </button>
                      )}
                      {['APPROVED', 'ORDERED', 'CONFIRMED', 'PARTIALLY_RECEIVED'].includes(po.status) && (
                        <button type="button" className="sp-btn sp-btn-sm sp-btn-success" onClick={() => openReceiveModal(po._id)}>
                          Receive Goods
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={Boolean(receivePo)} title={`Receive Goods — ${receivePo?.poNumber || ''}`} onClose={() => setReceivePo(null)}>
        <form onSubmit={handleReceiveSubmit}>
          {(receivePo?.items || []).map((item) => {
            const remaining = item.orderedQty - item.receivedQty;
            return (
              <div key={item._id} className="sp-field">
                <label className="sp-label">
                  {item.sku} — {item.productName} (Remaining: {remaining})
                </label>
                <input
                  type="number"
                  min={0}
                  max={remaining}
                  className="sp-input"
                  disabled={remaining === 0}
                  value={receiveQuantities[item.productId] ?? 0}
                  onChange={(e) =>
                    setReceiveQuantities((prev) => ({ ...prev, [item.productId]: e.target.value }))
                  }
                />
              </div>
            );
          })}
          <button type="submit" className="sp-btn sp-btn-primary">Confirm Goods Receipt</button>
        </form>
      </Modal>
    </div>
  );
}
