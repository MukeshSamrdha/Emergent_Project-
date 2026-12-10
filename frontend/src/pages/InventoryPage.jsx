import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, SlidersHorizontal } from 'lucide-react';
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

export default function InventoryPage() {
  const { organization } = useAuth();
  const { notify } = useToast();
  const currency = organization?.currency || 'INR';

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showProductModal, setShowProductModal] = useState(false);
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [showCatModal, setShowCatModal] = useState(false);

  const [prodForm, setProdForm] = useState({
    name: '',
    sku: '',
    categoryId: '',
    purchasePrice: 0,
    sellingPrice: 0,
    taxRate: 18,
    reorderThreshold: 10,
    safetyStock: 5,
    initialStock: 0,
    unit: 'pcs',
  });
  const [adjForm, setAdjForm] = useState({
    productId: '',
    type: 'ADJUSTMENT_IN',
    quantity: 1,
    reason: '',
  });
  const [catName, setCatName] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [prodRes, catRes] = await Promise.all([
        apiClient.get('/products', { params: { search: search || undefined, limit: 100 } }),
        apiClient.get('/categories'),
      ]);
      setProducts(prodRes.data.data || []);
      setCategories(catRes.data.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/products', {
        ...prodForm,
        categoryId: prodForm.categoryId || null,
        purchasePrice: Number(prodForm.purchasePrice),
        sellingPrice: Number(prodForm.sellingPrice),
        taxRate: Number(prodForm.taxRate),
        reorderThreshold: Number(prodForm.reorderThreshold),
        safetyStock: Number(prodForm.safetyStock),
        initialStock: Number(prodForm.initialStock),
      });
      notify('Product created and ledger initialized', 'success');
      setShowProductModal(false);
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleAdjustStock = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/inventory/adjust', {
        ...adjForm,
        quantity: Number(adjForm.quantity),
      });
      notify('Inventory adjusted and recorded in ledger', 'success');
      setShowAdjustModal(false);
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/categories', { name: catName });
      notify('Category created', 'success');
      setCatName('');
      setShowCatModal(false);
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const displayed = products.filter((p) => {
    if (!lowStockOnly) return true;
    return (p.stock?.availableQty || 0) <= (p.reorderThreshold || 0) + (p.safetyStock || 0);
  });

  return (
    <div>
      <PageHeader
        title="Product Catalog & Inventory"
        subtitle="Real-time Available = On-Hand − Reserved quantities backed by immutable stock ledgers."
        actions={
          <>
            <button type="button" className="sp-btn sp-btn-secondary" onClick={() => setShowCatModal(true)}>
              + Category
            </button>
            <button
              type="button"
              className="sp-btn sp-btn-secondary"
              onClick={() => {
                setAdjForm({ productId: products[0]?._id || '', type: 'ADJUSTMENT_IN', quantity: 1, reason: '' });
                setShowAdjustModal(true);
              }}
            >
              <SlidersHorizontal size={15} />
              Adjust Stock
            </button>
            <button type="button" className="sp-btn sp-btn-primary" onClick={() => setShowProductModal(true)}>
              <Plus size={15} />
              Add Product
            </button>
          </>
        }
      />

      <div className="sp-card" style={{ marginBottom: 16, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          className="sp-input"
          style={{ maxWidth: 320 }}
          placeholder="Search by product name, SKU, or barcode..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
          <input type="checkbox" checked={lowStockOnly} onChange={(e) => setLowStockOnly(e.target.checked)} />
          Low Stock Only
        </label>
      </div>

      <ErrorBanner message={error} onRetry={loadData} />

      {loading ? (
        <LoadingState />
      ) : displayed.length === 0 ? (
        <EmptyState title="No products found" description="Try clearing your search filter or add a new SKU." />
      ) : (
        <div className="sp-card sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Product</th>
                <th>Category</th>
                <th>Buy / Sell</th>
                <th>On-Hand</th>
                <th>Reserved</th>
                <th>Available</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {displayed.map((p) => {
                const avail = p.stock?.availableQty ?? 0;
                const threshold = (p.reorderThreshold || 0) + (p.safetyStock || 0);
                const isLow = avail <= threshold;
                return (
                  <tr key={p._id}>
                    <td className="sp-mono">{p.sku}</td>
                    <td>
                      <Link to={`/inventory/products/${p._id}`} style={{ color: '#2563eb', fontWeight: 600 }}>
                        {p.name}
                      </Link>
                    </td>
                    <td>{p.categoryId?.name || '-'}</td>
                    <td>
                      {formatCurrency(p.purchasePrice, currency)} / {formatCurrency(p.sellingPrice, currency)}
                    </td>
                    <td>{p.stock?.onHandQty ?? 0}</td>
                    <td>{p.stock?.reservedQty ?? 0}</td>
                    <td><strong>{avail}</strong> {p.unit}</td>
                    <td><StatusBadge status={isLow ? 'LOW_STOCK' : 'ACTIVE'} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={showProductModal} title="Create Product SKU" onClose={() => setShowProductModal(false)}>
        <form onSubmit={handleCreateProduct}>
          <div className="sp-grid sp-grid-2">
            <div className="sp-field">
              <label className="sp-label">Product Name</label>
              <input className="sp-input" required value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">SKU (Org Unique)</label>
              <input className="sp-input" required value={prodForm.sku} onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Category</label>
              <select className="sp-select" value={prodForm.categoryId} onChange={(e) => setProdForm({ ...prodForm, categoryId: e.target.value })}>
                <option value="">Uncategorized</option>
                {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
            </div>
            <div className="sp-field">
              <label className="sp-label">Unit</label>
              <input className="sp-input" value={prodForm.unit} onChange={(e) => setProdForm({ ...prodForm, unit: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Purchase Price</label>
              <input type="number" step="0.01" className="sp-input" required value={prodForm.purchasePrice} onChange={(e) => setProdForm({ ...prodForm, purchasePrice: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Selling Price</label>
              <input type="number" step="0.01" className="sp-input" required value={prodForm.sellingPrice} onChange={(e) => setProdForm({ ...prodForm, sellingPrice: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Reorder Threshold</label>
              <input type="number" className="sp-input" value={prodForm.reorderThreshold} onChange={(e) => setProdForm({ ...prodForm, reorderThreshold: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Opening Stock</label>
              <input type="number" className="sp-input" value={prodForm.initialStock} onChange={(e) => setProdForm({ ...prodForm, initialStock: e.target.value })} />
            </div>
          </div>
          <button type="submit" className="sp-btn sp-btn-primary">Save Product</button>
        </form>
      </Modal>

      <Modal open={showAdjustModal} title="Audited Stock Adjustment" onClose={() => setShowAdjustModal(false)}>
        <form onSubmit={handleAdjustStock}>
          <div className="sp-field">
            <label className="sp-label">Product</label>
            <select className="sp-select" required value={adjForm.productId} onChange={(e) => setAdjForm({ ...adjForm, productId: e.target.value })}>
              {products.map((p) => <option key={p._id} value={p._id}>{p.sku} — {p.name}</option>)}
            </select>
          </div>
          <div className="sp-grid sp-grid-2">
            <div className="sp-field">
              <label className="sp-label">Movement Type</label>
              <select className="sp-select" value={adjForm.type} onChange={(e) => setAdjForm({ ...adjForm, type: e.target.value })}>
                <option value="ADJUSTMENT_IN">Stock In (+)</option>
                <option value="ADJUSTMENT_OUT">Stock Out (-)</option>
              </select>
            </div>
            <div className="sp-field">
              <label className="sp-label">Quantity</label>
              <input type="number" min={1} className="sp-input" required value={adjForm.quantity} onChange={(e) => setAdjForm({ ...adjForm, quantity: e.target.value })} />
            </div>
          </div>
          <div className="sp-field">
            <label className="sp-label">Audit Reason</label>
            <input className="sp-input" required minLength={3} value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} placeholder="Cycle count correction / damaged units" />
          </div>
          <button type="submit" className="sp-btn sp-btn-primary">Record Adjustment</button>
        </form>
      </Modal>

      <Modal open={showCatModal} title="Create Category" onClose={() => setShowCatModal(false)}>
        <form onSubmit={handleCreateCategory}>
          <div className="sp-field">
            <label className="sp-label">Category Name</label>
            <input className="sp-input" required value={catName} onChange={(e) => setCatName(e.target.value)} />
          </div>
          <button type="submit" className="sp-btn sp-btn-primary">Create Category</button>
        </form>
      </Modal>
    </div>
  );
}
