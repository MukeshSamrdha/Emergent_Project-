import { useCallback, useEffect, useState } from 'react';
import { Plus, Scale } from 'lucide-react';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import {
  ErrorBanner,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
  formatCurrency,
} from '../components/ui.jsx';

export default function SuppliersPage() {
  const { organization } = useAuth();
  const { notify } = useToast();
  const currency = organization?.currency || 'INR';

  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [compareProductId, setCompareProductId] = useState('');
  const [compareQty, setCompareQty] = useState(25);
  const [comparison, setComparison] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showSupModal, setShowSupModal] = useState(false);
  const [showMapModal, setShowMapModal] = useState(false);
  const [supForm, setSupForm] = useState({ name: '', companyName: '', email: '', phone: '', reliabilityScore: 90, averageLeadTimeDays: 4 });
  const [mapForm, setMapForm] = useState({ supplierId: '', productId: '', unitCost: 50, moq: 10, leadTimeDays: 3, isPreferred: true });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [supRes, prodRes] = await Promise.all([
        apiClient.get('/suppliers?limit=100'),
        apiClient.get('/products?limit=100'),
      ]);
      const sups = supRes.data.data || [];
      const prods = prodRes.data.data || [];
      setSuppliers(sups);
      setProducts(prods);
      if (prods[0] && !compareProductId) {
        setCompareProductId(prods[0]._id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [compareProductId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const runComparison = async () => {
    if (!compareProductId) return;
    try {
      const res = await apiClient.get('/suppliers/compare', {
        params: { productId: compareProductId, quantity: compareQty },
      });
      setComparison(res.data.data?.suppliers || []);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleCreateSupplier = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/suppliers', {
        ...supForm,
        reliabilityScore: Number(supForm.reliabilityScore),
        averageLeadTimeDays: Number(supForm.averageLeadTimeDays),
      });
      notify('Supplier added', 'success');
      setShowSupModal(false);
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleMapProduct = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post(`/suppliers/${mapForm.supplierId}/products`, {
        productId: mapForm.productId,
        unitCost: Number(mapForm.unitCost),
        moq: Number(mapForm.moq),
        leadTimeDays: Number(mapForm.leadTimeDays),
        isPreferred: mapForm.isPreferred,
      });
      notify('Supplier product catalog mapped', 'success');
      setShowMapModal(false);
      runComparison();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Suppliers & Catalog Comparison"
        subtitle="Track vendor reliability, lead times, MOQs, and deterministic multi-factor scoring."
        actions={
          <>
            <button
              type="button"
              className="sp-btn sp-btn-secondary"
              onClick={() => {
                setMapForm({
                  supplierId: suppliers[0]?._id || '',
                  productId: products[0]?._id || '',
                  unitCost: 50,
                  moq: 10,
                  leadTimeDays: 3,
                  isPreferred: true,
                });
                setShowMapModal(true);
              }}
            >
              Map Product Pricing
            </button>
            <button type="button" className="sp-btn sp-btn-primary" onClick={() => setShowSupModal(true)}>
              <Plus size={15} />
              Add Supplier
            </button>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={loadData} />

      <div className="sp-card" style={{ marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 12px', fontSize: '1rem' }}>Deterministic Supplier Comparison Tool</h3>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
          <select className="sp-select" style={{ maxWidth: 320 }} value={compareProductId} onChange={(e) => setCompareProductId(e.target.value)}>
            {products.map((p) => <option key={p._id} value={p._id}>{p.sku} — {p.name}</option>)}
          </select>
          <input type="number" min={1} className="sp-input" style={{ width: 110 }} value={compareQty} onChange={(e) => setCompareQty(Number(e.target.value))} />
          <button type="button" className="sp-btn sp-btn-primary" onClick={runComparison}>
            <Scale size={15} />
            Compare Suppliers
          </button>
        </div>

        {comparison.length > 0 && (
          <div className="sp-table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Supplier</th>
                  <th>Unit Cost</th>
                  <th>Est. Total</th>
                  <th>MOQ</th>
                  <th>Lead Time</th>
                  <th>Reliability</th>
                  <th>Weighted Score</th>
                </tr>
              </thead>
              <tbody>
                {comparison.map((c, idx) => (
                  <tr key={c.supplierId}>
                    <td>#{idx + 1}</td>
                    <td><strong>{c.companyName}</strong></td>
                    <td>{formatCurrency(c.unitCost, currency)}</td>
                    <td>{formatCurrency(c.estimatedOrderCost, currency)}</td>
                    <td>{c.moq} {c.meetsMoq ? '✓' : '(Below MOQ)'}</td>
                    <td>{c.leadTimeDays} days</td>
                    <td>{c.reliabilityScore}%</td>
                    <td><strong>{c.totalScore}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {loading ? (
        <LoadingState />
      ) : (
        <div className="sp-card sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Company</th>
                <th>Contact</th>
                <th>Reliability</th>
                <th>Avg Lead Time</th>
                <th>PO History</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.map((s) => (
                <tr key={s._id}>
                  <td><strong>{s.companyName}</strong></td>
                  <td>
                    <div>{s.name}</div>
                    <div className="sp-muted">{s.email || s.phone || '-'}</div>
                  </td>
                  <td>{s.reliabilityScore}%</td>
                  <td>{s.averageLeadTimeDays} days</td>
                  <td>{s.onTimeOrdersCount}/{s.totalOrdersCount} on-time</td>
                  <td><StatusBadge status={s.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={showSupModal} title="Add Supplier" onClose={() => setShowSupModal(false)}>
        <form onSubmit={handleCreateSupplier}>
          <div className="sp-grid sp-grid-2">
            <div className="sp-field">
              <label className="sp-label">Company Name</label>
              <input className="sp-input" required value={supForm.companyName} onChange={(e) => setSupForm({ ...supForm, companyName: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Contact Person</label>
              <input className="sp-input" required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Email</label>
              <input type="email" className="sp-input" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Reliability Score (%)</label>
              <input type="number" min={0} max={100} className="sp-input" value={supForm.reliabilityScore} onChange={(e) => setSupForm({ ...supForm, reliabilityScore: e.target.value })} />
            </div>
          </div>
          <button type="submit" className="sp-btn sp-btn-primary">Save Supplier</button>
        </form>
      </Modal>

      <Modal open={showMapModal} title="Map Supplier Product Cost & MOQ" onClose={() => setShowMapModal(false)}>
        <form onSubmit={handleMapProduct}>
          <div className="sp-field">
            <label className="sp-label">Supplier</label>
            <select className="sp-select" required value={mapForm.supplierId} onChange={(e) => setMapForm({ ...mapForm, supplierId: e.target.value })}>
              {suppliers.map((s) => <option key={s._id} value={s._id}>{s.companyName}</option>)}
            </select>
          </div>
          <div className="sp-field">
            <label className="sp-label">Product</label>
            <select className="sp-select" required value={mapForm.productId} onChange={(e) => setMapForm({ ...mapForm, productId: e.target.value })}>
              {products.map((p) => <option key={p._id} value={p._id}>{p.sku} — {p.name}</option>)}
            </select>
          </div>
          <div className="sp-grid sp-grid-3">
            <div className="sp-field">
              <label className="sp-label">Unit Cost</label>
              <input type="number" step="0.01" className="sp-input" required value={mapForm.unitCost} onChange={(e) => setMapForm({ ...mapForm, unitCost: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">MOQ</label>
              <input type="number" min={1} className="sp-input" required value={mapForm.moq} onChange={(e) => setMapForm({ ...mapForm, moq: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Lead Time (Days)</label>
              <input type="number" min={1} className="sp-input" required value={mapForm.leadTimeDays} onChange={(e) => setMapForm({ ...mapForm, leadTimeDays: e.target.value })} />
            </div>
          </div>
          <button type="submit" className="sp-btn sp-btn-primary">Save Mapping</button>
        </form>
      </Modal>
    </div>
  );
}
