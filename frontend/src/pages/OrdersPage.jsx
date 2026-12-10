import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bot, Plus } from 'lucide-react';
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

export default function OrdersPage() {
  const { organization } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const currency = organization?.currency || 'INR';

  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showOrderModal, setShowOrderModal] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);
  const [orderForm, setOrderForm] = useState({
    customerId: '',
    submitImmediately: true,
    items: [{ productId: '', quantity: 1 }],
    notes: '',
  });
  const [aiText, setAiText] = useState('I need 50 LED bulbs, 20 fans and 15 switches.');
  const [aiCustomerId, setAiCustomerId] = useState('');
  const [aiParsing, setAiParsing] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ordRes, custRes, prodRes] = await Promise.all([
        apiClient.get('/orders', { params: { status: statusFilter || undefined, limit: 100 } }),
        apiClient.get('/customers?limit=100').catch(() => ({ data: { data: [] } })),
        apiClient.get('/products?limit=100').catch(() => ({ data: { data: [] } })),
      ]);
      setOrders(ordRes.data.data || []);
      const custList = custRes.data.data || [];
      const prodList = prodRes.data.data || [];
      setCustomers(custList);
      setProducts(prodList);
      if (custList[0]) setAiCustomerId((prev) => prev || custList[0]._id);
      setOrderForm((prev) => ({
        ...prev,
        customerId: prev.customerId || custList[0]?._id || '',
        items: prev.items.map((item) => ({
          ...item,
          productId: item.productId || prodList[0]?._id || '',
        })),
      }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/orders', {
        customerId: orderForm.customerId || customers[0]?._id || undefined,
        submitImmediately: orderForm.submitImmediately,
        notes: orderForm.notes,
        items: orderForm.items.map((i) => ({
          productId: i.productId || products[0]?._id,
          quantity: Number(i.quantity),
        })),
      });
      notify(`Order ${res.data.data.orderNumber} created`, 'success');
      setShowOrderModal(false);
      navigate(`/orders/${res.data.data._id}`);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleAiOrderParse = async (e) => {
    e.preventDefault();
    setAiParsing(true);
    try {
      const res = await apiClient.post('/ai/orders/parse', {
        text: aiText,
        customerId: aiCustomerId || null,
      });
      notify(res.data.data.result.reply, 'success');
      setShowAiModal(false);
      loadData();
      if (res.data.data.result.approval_ids?.length > 0) {
        navigate('/approvals');
      }
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setAiParsing(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Orders"
        subtitle="Manage customer orders, atomic inventory reservations, and fulfilment readiness."
        actions={
          <>
            <button type="button" className="sp-btn sp-btn-secondary" onClick={() => setShowAiModal(true)}>
              <Bot size={15} />
              AI Order Parser
            </button>
            <button
              type="button"
              className="sp-btn sp-btn-primary"
              disabled={loading || products.length === 0}
              onClick={() => {
                setOrderForm({
                  customerId: customers[0]?._id || '',
                  submitImmediately: true,
                  items: [{ productId: products[0]?._id || '', quantity: 5 }],
                  notes: '',
                });
                setShowOrderModal(true);
              }}
            >
              <Plus size={15} />
              Create Order
            </button>
          </>
        }
      />

      <div className="sp-card" style={{ marginBottom: 16, display: 'flex', gap: 12, alignItems: 'center' }}>
        <select className="sp-select" style={{ maxWidth: 240 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Statuses</option>
          {['DRAFT', 'SUBMITTED', 'VALIDATED', 'APPROVED', 'PROCESSING', 'READY_FOR_DISPATCH', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'].map((s) => (
            <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>
          ))}
        </select>
      </div>

      <ErrorBanner message={error} onRetry={loadData} />

      {loading ? (
        <LoadingState />
      ) : orders.length === 0 ? (
        <EmptyState title="No orders found" description="Create a structured order or parse a natural-language request with AI." />
      ) : (
        <div className="sp-card sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Order #</th>
                <th>Customer</th>
                <th>Source</th>
                <th>Total</th>
                <th>Status</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o._id}>
                  <td className="sp-mono">
                    <Link to={`/orders/${o._id}`} style={{ color: '#2563eb', fontWeight: 700 }}>
                      {o.orderNumber}
                    </Link>
                  </td>
                  <td>{o.customerId?.companyName || '-'}</td>
                  <td><StatusBadge status={o.source} /></td>
                  <td><strong>{formatCurrency(o.totalAmount, currency)}</strong></td>
                  <td><StatusBadge status={o.status} /></td>
                  <td className="sp-muted">{formatDate(o.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={showOrderModal} title="Create Customer Order" onClose={() => setShowOrderModal(false)}>
        <form onSubmit={handleCreateOrder}>
          {customers.length > 0 && (
            <div className="sp-field">
              <label className="sp-label">Customer</label>
              <select className="sp-select" value={orderForm.customerId} onChange={(e) => setOrderForm({ ...orderForm, customerId: e.target.value })}>
                {customers.map((c) => <option key={c._id} value={c._id}>{c.companyName}</option>)}
              </select>
            </div>
          )}

          {orderForm.items.map((line, idx) => (
            <div key={idx} className="sp-grid sp-grid-2">
              <div className="sp-field">
                <label className="sp-label">Product</label>
                <select
                  className="sp-select"
                  value={line.productId}
                  onChange={(e) => {
                    const next = [...orderForm.items];
                    next[idx].productId = e.target.value;
                    setOrderForm({ ...orderForm, items: next });
                  }}
                >
                  {products.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.sku} — {p.name} (Avail: {p.stock?.availableQty ?? 0})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sp-field">
                <label className="sp-label">Quantity</label>
                <input
                  type="number"
                  min={1}
                  className="sp-input"
                  value={line.quantity}
                  onChange={(e) => {
                    const next = [...orderForm.items];
                    next[idx].quantity = e.target.value;
                    setOrderForm({ ...orderForm, items: next });
                  }}
                />
              </div>
            </div>
          ))}

          <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
            <button
              type="button"
              className="sp-btn sp-btn-sm sp-btn-secondary"
              onClick={() =>
                setOrderForm({
                  ...orderForm,
                  items: [...orderForm.items, { productId: products[0]?._id || '', quantity: 1 }],
                })
              }
            >
              + Add Line Item
            </button>
          </div>

          <div className="sp-field">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.88rem' }}>
              <input
                type="checkbox"
                checked={orderForm.submitImmediately}
                onChange={(e) => setOrderForm({ ...orderForm, submitImmediately: e.target.checked })}
              />
              Submit immediately (otherwise save as DRAFT)
            </label>
          </div>
          <button type="submit" className="sp-btn sp-btn-primary">Create Order</button>
        </form>
      </Modal>

      <Modal open={showAiModal} title="AI Natural-Language Order Parser" onClose={() => setShowAiModal(false)}>
        <form onSubmit={handleAiOrderParse}>
          {customers.length > 0 && (
            <div className="sp-field">
              <label className="sp-label">Customer</label>
              <select className="sp-select" value={aiCustomerId} onChange={(e) => setAiCustomerId(e.target.value)}>
                {customers.map((c) => <option key={c._id} value={c._id}>{c.companyName}</option>)}
              </select>
            </div>
          )}
          <div className="sp-field">
            <label className="sp-label">Order Message / Description</label>
            <textarea className="sp-textarea" rows={3} required value={aiText} onChange={(e) => setAiText(e.target.value)} />
          </div>
          <button type="submit" className="sp-btn sp-btn-primary" disabled={aiParsing}>
            {aiParsing ? 'Running Multi-Agent Workflow...' : 'Parse Order & Check Stock'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
