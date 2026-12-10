import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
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
} from '../components/ui.jsx';

export default function CustomersPage() {
  const { organization } = useAuth();
  const { notify } = useToast();
  const currency = organization?.currency || 'INR';

  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    name: '',
    companyName: '',
    email: '',
    phone: '',
    creditLimit: 100000,
    paymentTermsDays: 30,
    shippingAddress: '',
  });

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/customers', { params: { search: search || undefined, limit: 100 } });
      setCustomers(res.data.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/customers', {
        ...form,
        creditLimit: Number(form.creditLimit),
        paymentTermsDays: Number(form.paymentTermsDays),
      });
      notify('Customer added', 'success');
      setShowModal(false);
      setForm({ name: '', companyName: '', email: '', phone: '', creditLimit: 100000, paymentTermsDays: 30, shippingAddress: '' });
      loadCustomers();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const toggleCreditHold = async (c) => {
    const nextStatus = c.status === 'CREDIT_HOLD' ? 'ACTIVE' : 'CREDIT_HOLD';
    try {
      await apiClient.patch(`/customers/${c._id}`, { status: nextStatus });
      notify(`Customer status updated to ${nextStatus}`, 'success');
      loadCustomers();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Customers & Retailers"
        subtitle="Manage B2B buyers, credit limits, and outstanding receivable balances."
        actions={
          <button type="button" className="sp-btn sp-btn-primary" onClick={() => setShowModal(true)}>
            <Plus size={15} />
            Add Customer
          </button>
        }
      />

      <div className="sp-card" style={{ marginBottom: 16 }}>
        <input
          className="sp-input"
          style={{ maxWidth: 340 }}
          placeholder="Search customers by name, company, or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <ErrorBanner message={error} onRetry={loadCustomers} />

      {loading ? (
        <LoadingState />
      ) : customers.length === 0 ? (
        <EmptyState title="No customers found" description="Add a customer account to begin creating orders." />
      ) : (
        <div className="sp-card sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Company</th>
                <th>Contact</th>
                <th>Credit Limit</th>
                <th>Outstanding</th>
                <th>Terms</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c._id}>
                  <td><strong>{c.companyName}</strong></td>
                  <td>
                    <div>{c.name}</div>
                    <div className="sp-muted">{c.email || c.phone || '-'}</div>
                  </td>
                  <td>{formatCurrency(c.creditLimit, currency)}</td>
                  <td><strong>{formatCurrency(c.outstandingBalance, currency)}</strong></td>
                  <td>{c.paymentTermsDays} days</td>
                  <td><StatusBadge status={c.status} /></td>
                  <td>
                    <button type="button" className="sp-btn sp-btn-sm sp-btn-secondary" onClick={() => toggleCreditHold(c)}>
                      {c.status === 'CREDIT_HOLD' ? 'Lift Hold' : 'Credit Hold'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={showModal} title="Add Customer" onClose={() => setShowModal(false)}>
        <form onSubmit={handleCreate}>
          <div className="sp-grid sp-grid-2">
            <div className="sp-field">
              <label className="sp-label">Company Name</label>
              <input className="sp-input" required value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Primary Contact Name</label>
              <input className="sp-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Email</label>
              <input type="email" className="sp-input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Phone</label>
              <input className="sp-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Credit Limit</label>
              <input type="number" className="sp-input" value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Payment Terms (Days)</label>
              <input type="number" className="sp-input" value={form.paymentTermsDays} onChange={(e) => setForm({ ...form, paymentTermsDays: e.target.value })} />
            </div>
          </div>
          <div className="sp-field">
            <label className="sp-label">Shipping Address</label>
            <input className="sp-input" value={form.shippingAddress} onChange={(e) => setForm({ ...form, shippingAddress: e.target.value })} />
          </div>
          <button type="submit" className="sp-btn sp-btn-primary">Create Customer</button>
        </form>
      </Modal>
    </div>
  );
}
