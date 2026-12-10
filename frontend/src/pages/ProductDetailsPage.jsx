import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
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

export default function ProductDetailsPage() {
  const { id } = useParams();
  const { organization } = useAuth();
  const { notify } = useToast();
  const currency = organization?.currency || 'INR';

  const [product, setProduct] = useState(null);
  const [ledger, setLedger] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [forecast, setForecast] = useState(null);
  const [editPrice, setEditPrice] = useState('');
  const [editReorder, setEditReorder] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDetails = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [prodRes, ledgerRes, supRes] = await Promise.all([
        apiClient.get(`/products/${id}`),
        apiClient.get(`/inventory/${id}/ledger`),
        apiClient.get(`/suppliers/compare?productId=${id}&quantity=25`),
      ]);
      const p = prodRes.data.data;
      setProduct(p);
      setEditPrice(String(p.sellingPrice));
      setEditReorder(String(p.reorderThreshold));
      setLedger(ledgerRes.data.data || []);
      setSuppliers(supRes.data.data?.suppliers || []);

      try {
        const fcRes = await apiClient.get(`/ai/forecasts/demand?productId=${id}&horizonDays=14`);
        setForecast(fcRes.data.data);
      } catch {
        setForecast(null);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await apiClient.patch(`/products/${id}`, {
        sellingPrice: Number(editPrice),
        reorderThreshold: Number(editReorder),
      });
      notify('Product pricing & reorder threshold updated', 'success');
      loadDetails();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  if (loading) return <LoadingState />;
  if (error) return <ErrorBanner message={error} onRetry={loadDetails} />;
  if (!product) return null;

  return (
    <div>
      <PageHeader
        title={`${product.name} (${product.sku})`}
        subtitle={product.description || 'Product stock balances, supplier quotes, AI demand forecast, and immutable ledger.'}
      />

      <div className="sp-grid sp-grid-4" style={{ marginBottom: 20 }}>
        <div className="sp-card">
          <div className="sp-kpi-label">On-Hand Stock</div>
          <div className="sp-kpi-value">{product.stock?.onHandQty ?? 0}</div>
        </div>
        <div className="sp-card">
          <div className="sp-kpi-label">Reserved Stock</div>
          <div className="sp-kpi-value">{product.stock?.reservedQty ?? 0}</div>
        </div>
        <div className="sp-card">
          <div className="sp-kpi-label">Available Stock</div>
          <div className="sp-kpi-value">{product.stock?.availableQty ?? 0}</div>
        </div>
        <div className="sp-card">
          <div className="sp-kpi-label">Purchase / Selling</div>
          <div className="sp-kpi-value" style={{ fontSize: '1.15rem' }}>
            {formatCurrency(product.purchasePrice, currency)} / {formatCurrency(product.sellingPrice, currency)}
          </div>
        </div>
      </div>

      <div className="sp-grid sp-grid-2" style={{ marginBottom: 20 }}>
        <form className="sp-card" onSubmit={handleSave}>
          <h3 style={{ margin: '0 0 12px' }}>Update Pricing &amp; Reorder Rule</h3>
          <div className="sp-grid sp-grid-2">
            <div className="sp-field">
              <label className="sp-label">Selling Price</label>
              <input type="number" step="0.01" className="sp-input" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Reorder Threshold</label>
              <input type="number" className="sp-input" value={editReorder} onChange={(e) => setEditReorder(e.target.value)} />
            </div>
          </div>
          <button type="submit" className="sp-btn sp-btn-primary">Save Product Settings</button>
        </form>

        <div className="sp-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h3 style={{ margin: 0 }}>14-Day AI Demand Forecast</h3>
            <StatusBadge status="INFO" />
          </div>
          {forecast ? (
            <>
              <div className="sp-kpi-value" style={{ marginBottom: 6 }}>
                {forecast.forecast_total_units} {product.unit}
              </div>
              <div className="sp-muted" style={{ marginBottom: 8 }}>
                90% Confidence Interval: {forecast.lower_bound_units} – {forecast.upper_bound_units} units
              </div>
              <ul className="sp-muted" style={{ margin: '0 0 8px', paddingLeft: 18 }}>
                {(forecast.factors || []).map((f, idx) => <li key={idx}>{f}</li>)}
              </ul>
              <div className="sp-muted" style={{ fontStyle: 'italic' }}>{forecast.disclaimer}</div>
            </>
          ) : (
            <p className="sp-muted">Demand forecast unavailable (AI service offline or insufficient access).</p>
          )}
        </div>
      </div>

      <div className="sp-card" style={{ marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 12px' }}>Supplier Comparison (Qty: 25)</h3>
        <div className="sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Unit Cost</th>
                <th>MOQ</th>
                <th>Lead Time</th>
                <th>Reliability</th>
                <th>Score</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.map((s) => (
                <tr key={s.supplierId}>
                  <td><strong>{s.companyName}</strong></td>
                  <td>{formatCurrency(s.unitCost, currency)}</td>
                  <td>{s.moq} {s.meetsMoq ? '✓' : '(Below MOQ)'}</td>
                  <td>{s.leadTimeDays} days</td>
                  <td>{s.reliabilityScore}%</td>
                  <td><strong>{s.totalScore}</strong>/100</td>
                </tr>
              ))}
              {suppliers.length === 0 && (
                <tr><td colSpan={6} className="sp-muted">No supplier mappings configured for this product.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="sp-card">
        <h3 style={{ margin: '0 0 12px' }}>Immutable Inventory Transaction Ledger</h3>
        <div className="sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>On-Hand Δ</th>
                <th>Reserved Δ</th>
                <th>On-Hand After</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {ledger.map((tx) => (
                <tr key={tx._id}>
                  <td>{formatDate(tx.createdAt)}</td>
                  <td><StatusBadge status={tx.type} /></td>
                  <td>{tx.quantityDelta >= 0 ? `+${tx.quantityDelta}` : tx.quantityDelta}</td>
                  <td>{tx.reservedDelta >= 0 ? `+${tx.reservedDelta}` : tx.reservedDelta}</td>
                  <td>{tx.onHandAfter}</td>
                  <td className="sp-muted">{tx.reason || tx.referenceType}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
