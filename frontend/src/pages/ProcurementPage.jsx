import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  formatCurrency,
} from '../components/ui.jsx';

export default function ProcurementPage() {
  const { organization } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const currency = organization?.currency || 'INR';

  const [recs, setRecs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRecommendations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/procurement/recommendations');
      setRecs(res.data.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRecommendations();
  }, [loadRecommendations]);

  const handleCreateDraftPo = async (rec) => {
    if (!rec.topSupplier) {
      notify('No supplier mapped to this product', 'error');
      return;
    }
    try {
      const qty = Math.max(rec.recommendedOrderQty, rec.topSupplier.moq || 1);
      await apiClient.post('/procurement/purchase-orders', {
        supplierId: rec.topSupplier.supplierId,
        items: [{ productId: rec.productId, quantity: qty, unitCost: rec.topSupplier.unitCost }],
        recommendationReason: `Replenishment shortfall (${rec.availableQty} available vs threshold)`,
      });
      notify(`PO Draft created with ${rec.topSupplier.companyName}`, 'success');
      navigate('/procurement/purchase-orders');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Procurement & Replenishment"
        subtitle="Real-time low-stock shortfall calculations paired with best-ranked active suppliers."
        actions={
          <Link to="/procurement/purchase-orders" className="sp-btn sp-btn-secondary">
            View All Purchase Orders
          </Link>
        }
      />

      <ErrorBanner message={error} onRetry={loadRecommendations} />

      {loading ? (
        <LoadingState />
      ) : recs.length === 0 ? (
        <EmptyState title="No replenishment required" description="All SKUs are adequately stocked including incoming POs." />
      ) : (
        <div className="sp-card sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Product</th>
                <th>Available / Incoming</th>
                <th>Recommended Qty</th>
                <th>Top Supplier</th>
                <th>Unit Cost</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {recs.map((r) => (
                <tr key={r.productId}>
                  <td className="sp-mono">{r.sku}</td>
                  <td><strong>{r.name}</strong></td>
                  <td>{r.availableQty} avail · {r.incomingPoQty} incoming</td>
                  <td><strong>{r.recommendedOrderQty}</strong> {r.unit}</td>
                  <td>{r.topSupplier ? `${r.topSupplier.companyName} (${r.topSupplier.totalScore})` : 'None mapped'}</td>
                  <td>{r.topSupplier ? formatCurrency(r.topSupplier.unitCost, currency) : '-'}</td>
                  <td>
                    <button
                      type="button"
                      className="sp-btn sp-btn-sm sp-btn-primary"
                      disabled={!r.topSupplier}
                      onClick={() => handleCreateDraftPo(r)}
                    >
                      Draft PO
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
