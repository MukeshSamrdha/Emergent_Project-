import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { apiClient } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
  formatDate,
} from '../components/ui.jsx';

export default function ShipmentsPage() {
  const { notify } = useToast();

  const [shipments, setShipments] = useState([]);
  const [readyOrders, setReadyOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    orderId: '',
    driverName: '',
    driverPhone: '',
    vehicleNumber: '',
    dispatchImmediately: true,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [shpRes, ordRes] = await Promise.all([
        apiClient.get('/shipments?limit=100'),
        apiClient.get('/orders?limit=100'),
      ]);
      setShipments(shpRes.data.data || []);
      const eligible = (ordRes.data.data || []).filter((o) =>
        ['APPROVED', 'PROCESSING', 'READY_FOR_DISPATCH'].includes(o.status),
      );
      setReadyOrders(eligible);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/shipments', form);
      notify('Shipment created', 'success');
      setShowModal(false);
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleStatusChange = async (shipmentId, status) => {
    try {
      await apiClient.patch(`/shipments/${shipmentId}/status`, { status });
      notify(`Shipment marked ${status}`, 'success');
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Shipments & Fulfilment"
        subtitle="Dispatch approved orders, assign drivers, and confirm final deliveries."
        actions={
          <button
            type="button"
            className="sp-btn sp-btn-primary"
            disabled={readyOrders.length === 0}
            onClick={() => {
              setForm({
                orderId: readyOrders[0]?._id || '',
                driverName: '',
                driverPhone: '',
                vehicleNumber: '',
                dispatchImmediately: true,
              });
              setShowModal(true);
            }}
          >
            <Plus size={15} />
            Create Shipment
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={loadData} />

      {loading ? (
        <LoadingState />
      ) : shipments.length === 0 ? (
        <EmptyState title="No shipments yet" description="Approve an order first, then stage or dispatch its shipment." />
      ) : (
        <div className="sp-card sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Shipment #</th>
                <th>Order #</th>
                <th>Customer</th>
                <th>Driver / Vehicle</th>
                <th>Dispatched</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {shipments.map((s) => (
                <tr key={s._id}>
                  <td className="sp-mono"><strong>{s.shipmentNumber}</strong></td>
                  <td className="sp-mono">{s.orderId?.orderNumber || '-'}</td>
                  <td>{s.customerId?.companyName || '-'}</td>
                  <td className="sp-muted">{s.driverName || '-'} {s.vehicleNumber ? `(${s.vehicleNumber})` : ''}</td>
                  <td className="sp-muted">{formatDate(s.dispatchedAt)}</td>
                  <td><StatusBadge status={s.status} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {s.status === 'PENDING_DISPATCH' && (
                        <button type="button" className="sp-btn sp-btn-sm sp-btn-primary" onClick={() => handleStatusChange(s._id, 'DISPATCHED')}>
                          Dispatch
                        </button>
                      )}
                      {['DISPATCHED', 'IN_TRANSIT'].includes(s.status) && (
                        <>
                          <button type="button" className="sp-btn sp-btn-sm sp-btn-success" onClick={() => handleStatusChange(s._id, 'DELIVERED')}>
                            Mark Delivered
                          </button>
                          <button type="button" className="sp-btn sp-btn-sm sp-btn-danger" onClick={() => handleStatusChange(s._id, 'FAILED_DELIVERY')}>
                            Failed
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={showModal} title="Create Shipment" onClose={() => setShowModal(false)}>
        <form onSubmit={handleCreate}>
          <div className="sp-field">
            <label className="sp-label">Approved / Ready Order</label>
            <select className="sp-select" required value={form.orderId} onChange={(e) => setForm({ ...form, orderId: e.target.value })}>
              {readyOrders.map((o) => <option key={o._id} value={o._id}>{o.orderNumber} — {o.customerId?.companyName}</option>)}
            </select>
          </div>
          <div className="sp-grid sp-grid-2">
            <div className="sp-field">
              <label className="sp-label">Driver Name</label>
              <input className="sp-input" value={form.driverName} onChange={(e) => setForm({ ...form, driverName: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Vehicle Number</label>
              <input className="sp-input" value={form.vehicleNumber} onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value })} />
            </div>
          </div>
          <div className="sp-field">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={form.dispatchImmediately} onChange={(e) => setForm({ ...form, dispatchImmediately: e.target.checked })} />
              Dispatch immediately (deducts reserved stock)
            </label>
          </div>
          <button type="submit" className="sp-btn sp-btn-primary">Create Shipment</button>
        </form>
      </Modal>
    </div>
  );
}
