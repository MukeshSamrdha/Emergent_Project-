import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { ErrorBanner, PageHeader } from '../components/ui.jsx';

export default function OnboardingPage() {
  const { organization, refreshProfile } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    taxId: organization?.taxId || '',
    currency: organization?.currency || 'INR',
    timezone: 'Asia/Kolkata',
    defaultTaxRate: 18,
    warehousesText: 'MAIN, WEST',
    line1: '',
    city: '',
    state: '',
    postalCode: '',
    country: 'India',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const warehouses = form.warehousesText
        .split(',')
        .map((w) => w.trim().toUpperCase())
        .filter(Boolean);
      await apiClient.post('/organizations/onboarding', {
        taxId: form.taxId,
        currency: form.currency,
        timezone: form.timezone,
        defaultTaxRate: Number(form.defaultTaxRate),
        warehouses: warehouses.length ? warehouses : ['MAIN'],
        address: {
          line1: form.line1,
          city: form.city,
          state: form.state,
          postalCode: form.postalCode,
          country: form.country,
        },
      });
      await refreshProfile();
      notify('Organization onboarding completed!', 'success');
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: 680 }}>
      <PageHeader
        title="Organization Onboarding"
        subtitle="Configure tax defaults, currency, and warehouse codes before launching operations."
      />
      <ErrorBanner message={error} />
      <form className="sp-card" onSubmit={handleSubmit}>
        <div className="sp-grid sp-grid-2">
          <div className="sp-field">
            <label className="sp-label">Tax / GST ID</label>
            <input className="sp-input" value={form.taxId} onChange={(e) => setForm({ ...form, taxId: e.target.value })} />
          </div>
          <div className="sp-field">
            <label className="sp-label">Default Tax Rate (%)</label>
            <input type="number" className="sp-input" min={0} max={100} value={form.defaultTaxRate} onChange={(e) => setForm({ ...form, defaultTaxRate: e.target.value })} />
          </div>
          <div className="sp-field">
            <label className="sp-label">Currency</label>
            <input className="sp-input" maxLength={3} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} />
          </div>
          <div className="sp-field">
            <label className="sp-label">Warehouses (comma-separated)</label>
            <input className="sp-input" value={form.warehousesText} onChange={(e) => setForm({ ...form, warehousesText: e.target.value })} />
          </div>
        </div>
        <div className="sp-field">
          <label className="sp-label">Business Address</label>
          <input className="sp-input" placeholder="Street address" value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} />
        </div>
        <div className="sp-grid sp-grid-3">
          <div className="sp-field">
            <label className="sp-label">City</label>
            <input className="sp-input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </div>
          <div className="sp-field">
            <label className="sp-label">State</label>
            <input className="sp-input" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
          </div>
          <div className="sp-field">
            <label className="sp-label">Postal Code</label>
            <input className="sp-input" value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} />
          </div>
        </div>
        <button type="submit" className="sp-btn sp-btn-primary" disabled={saving}>
          {saving ? 'Saving Configuration...' : 'Complete Onboarding'}
        </button>
      </form>
    </div>
  );
}
