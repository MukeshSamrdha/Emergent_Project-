import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { ErrorBanner } from '../components/ui.jsx';

export default function RegisterPage() {
  const { registerBusiness } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    organizationName: '',
    businessType: 'WHOLESALE_DISTRIBUTION',
    currency: 'INR',
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    phone: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await registerBusiness(form);
      notify('Business workspace created! Complete onboarding to continue.', 'success');
      navigate('/onboarding');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sp-container" style={{ maxWidth: 520, paddingTop: 40, paddingBottom: 56 }}>
      <div className="sp-card">
        <h1 style={{ margin: '0 0 6px', fontSize: '1.45rem' }}>Register Your Business</h1>
        <p className="sp-muted" style={{ margin: '0 0 20px' }}>
          Create an isolated multi-tenant StockPilot workspace.
        </p>

        <ErrorBanner message={error} />

        <form onSubmit={handleSubmit}>
          <div className="sp-field">
            <label className="sp-label" htmlFor="organizationName">Business / Organization Name</label>
            <input
              id="organizationName"
              name="organizationName"
              className="sp-input"
              required
              value={form.organizationName}
              onChange={handleChange}
              placeholder="e.g., Sunrise Wholesale Distributors"
            />
          </div>

          <div className="sp-grid sp-grid-2">
            <div className="sp-field">
              <label className="sp-label" htmlFor="firstName">Owner First Name</label>
              <input id="firstName" name="firstName" className="sp-input" required value={form.firstName} onChange={handleChange} />
            </div>
            <div className="sp-field">
              <label className="sp-label" htmlFor="lastName">Owner Last Name</label>
              <input id="lastName" name="lastName" className="sp-input" required value={form.lastName} onChange={handleChange} />
            </div>
          </div>

          <div className="sp-field">
            <label className="sp-label" htmlFor="email">Work Email</label>
            <input id="email" name="email" type="email" className="sp-input" required value={form.email} onChange={handleChange} />
          </div>

          <div className="sp-grid sp-grid-2">
            <div className="sp-field">
              <label className="sp-label" htmlFor="phone">Phone (Optional)</label>
              <input id="phone" name="phone" className="sp-input" value={form.phone} onChange={handleChange} />
            </div>
            <div className="sp-field">
              <label className="sp-label" htmlFor="currency">Currency</label>
              <select id="currency" name="currency" className="sp-select" value={form.currency} onChange={handleChange}>
                <option value="INR">INR</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </div>
          </div>

          <div className="sp-field">
            <label className="sp-label" htmlFor="password">
              Password (10+ chars, upper, lower, digit, symbol)
            </label>
            <input
              id="password"
              name="password"
              type="password"
              className="sp-input"
              required
              minLength={10}
              value={form.password}
              onChange={handleChange}
            />
          </div>

          <button type="submit" className="sp-btn sp-btn-primary" style={{ width: '100%' }} disabled={submitting}>
            {submitting ? 'Creating Workspace...' : 'Create Business Account'}
          </button>
        </form>

        <p className="sp-muted" style={{ marginTop: 16, textAlign: 'center' }}>
          Already registered? <Link to="/login" style={{ color: '#2563eb', fontWeight: 600 }}>Sign in</Link>
        </p>
      </div>
    </div>
  );
}
