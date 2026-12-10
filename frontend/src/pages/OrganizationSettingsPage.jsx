import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { ErrorBanner, LoadingState, PageHeader, StatusBadge, formatDate } from '../components/ui.jsx';

export default function OrganizationSettingsPage() {
  const { refreshProfile } = useAuth();
  const { notify } = useToast();

  const [form, setForm] = useState({ name: '', taxId: '', currency: 'INR', defaultTaxRate: 18 });
  const [audits, setAudits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [orgRes, auditRes] = await Promise.all([
        apiClient.get('/organizations/current'),
        apiClient.get('/audit-logs?limit=25').catch(() => ({ data: { data: [] } })),
      ]);
      const org = orgRes.data.data;
      setForm({
        name: org.name || '',
        taxId: org.taxId || '',
        currency: org.currency || 'INR',
        defaultTaxRate: org.settings?.defaultTaxRate ?? 18,
      });
      setAudits(auditRes.data.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await apiClient.patch('/organizations/current', {
        name: form.name,
        taxId: form.taxId,
        currency: form.currency,
        settings: { defaultTaxRate: Number(form.defaultTaxRate) },
      });
      await refreshProfile();
      notify('Organization settings updated', 'success');
      loadSettings();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div>
      <PageHeader
        title="Organization Settings & Audit Trail"
        subtitle="Manage workspace tax defaults and inspect immutable organization audit logs."
      />

      <ErrorBanner message={error} onRetry={loadSettings} />

      <form className="sp-card" style={{ marginBottom: 20, maxWidth: 680 }} onSubmit={handleSave}>
        <div className="sp-grid sp-grid-2">
          <div className="sp-field">
            <label className="sp-label">Organization Name</label>
            <input className="sp-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="sp-field">
            <label className="sp-label">Tax / GST ID</label>
            <input className="sp-input" value={form.taxId} onChange={(e) => setForm({ ...form, taxId: e.target.value })} />
          </div>
          <div className="sp-field">
            <label className="sp-label">Currency</label>
            <input className="sp-input" maxLength={3} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} />
          </div>
          <div className="sp-field">
            <label className="sp-label">Default Tax Rate (%)</label>
            <input type="number" className="sp-input" value={form.defaultTaxRate} onChange={(e) => setForm({ ...form, defaultTaxRate: e.target.value })} />
          </div>
        </div>
        <button type="submit" className="sp-btn sp-btn-primary">Save Settings</button>
      </form>

      <div className="sp-card sp-table-wrap">
        <h3 style={{ margin: '0 0 12px' }}>Organization Audit Logs</h3>
        <table className="sp-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Action</th>
              <th>Entity</th>
              <th>Actor Type</th>
              <th>Role</th>
            </tr>
          </thead>
          <tbody>
            {audits.map((a) => (
              <tr key={a._id}>
                <td className="sp-muted">{formatDate(a.createdAt)}</td>
                <td className="sp-mono">{a.action}</td>
                <td>{a.entityType}</td>
                <td><StatusBadge status={a.actorType} /></td>
                <td>{a.actorRole}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
