import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { ErrorBanner } from '../components/ui.jsx';

export default function LoginPage() {
  const { login } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login'); // login | forgot | reset | invite | verify
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await login(email, password);
      notify(`Signed in as ${data.user.firstName} (${data.user.role})`, 'success');
      if (data.organization && !data.organization.onboardingCompleted) {
        navigate('/onboarding');
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = async (demoEmail) => {
    setEmail(demoEmail);
    setPassword('DemoUser@2026!');
    setError('');
    setLoading(true);
    try {
      const data = await login(demoEmail, 'DemoUser@2026!');
      notify(`Signed in to ${data.organization?.name || 'Platform Admin'}`, 'success');
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRecoverySubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      if (mode === 'forgot') {
        await apiClient.post('/auth/forgot-password', { email });
        setInfoMsg('If that email exists, a reset token has been dispatched.');
        setMode('reset');
      } else if (mode === 'reset') {
        await apiClient.post('/auth/reset-password', { token, newPassword });
        notify('Password reset successful. Please sign in.', 'success');
        setMode('login');
      } else if (mode === 'invite') {
        await apiClient.post('/users/accept-invite', { token, password: newPassword });
        notify('Invitation accepted. You can now sign in.', 'success');
        setMode('login');
      } else if (mode === 'verify') {
        await apiClient.post('/auth/verify-email', { token });
        notify('Email verified successfully.', 'success');
        setMode('login');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="sp-container" style={{ maxWidth: 480, paddingTop: 40, paddingBottom: 56 }}>
      <div className="sp-card">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 18 }}>
          {[
            ['login', 'Sign In'],
            ['forgot', 'Forgot Password'],
            ['reset', 'Reset Token'],
            ['invite', 'Accept Invite'],
            ['verify', 'Verify Email'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`sp-btn sp-btn-sm ${mode === key ? 'sp-btn-primary' : 'sp-btn-secondary'}`}
              onClick={() => {
                setMode(key);
                setError('');
                setInfoMsg('');
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <ErrorBanner message={error} />
        {infoMsg && (
          <div className="sp-card" style={{ background: '#eff6ff', marginBottom: 14, padding: 12 }}>
            {infoMsg}
          </div>
        )}

        {mode === 'login' ? (
          <>
            <h1 style={{ margin: '0 0 6px', fontSize: '1.35rem' }}>Sign In to StockPilot</h1>
            <p className="sp-muted" style={{ margin: '0 0 18px' }}>
              Access your organization&apos;s ERP &amp; AI operations workspace.
            </p>
            <form onSubmit={handleLogin}>
              <div className="sp-field">
                <label className="sp-label" htmlFor="login-email">Email</label>
                <input
                  id="login-email"
                  type="email"
                  className="sp-input"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="sp-field">
                <label className="sp-label" htmlFor="login-password">Password</label>
                <input
                  id="login-password"
                  type="password"
                  className="sp-input"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="sp-btn sp-btn-primary" style={{ width: '100%' }} disabled={loading}>
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>

            <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border-color)' }}>
              <div className="sp-label" style={{ marginBottom: 8 }}>Quick Demo Login (Seeded Accounts)</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="sp-btn sp-btn-sm sp-btn-secondary"
                  disabled={loading}
                  onClick={() => handleQuickDemo('owner@apex.stockpilot.local')}
                >
                  Apex Electricals Owner
                </button>
                <button
                  type="button"
                  className="sp-btn sp-btn-sm sp-btn-secondary"
                  disabled={loading}
                  onClick={() => handleQuickDemo('owner@metro.stockpilot.local')}
                >
                  Metro Hardware Owner
                </button>
              </div>
            </div>
          </>
        ) : (
          <form onSubmit={handleRecoverySubmit}>
            <h2 style={{ margin: '0 0 12px', fontSize: '1.2rem' }}>
              {mode === 'forgot' && 'Request Password Reset'}
              {mode === 'reset' && 'Reset Password with Token'}
              {mode === 'invite' && 'Accept Team Invitation'}
              {mode === 'verify' && 'Verify Email Address'}
            </h2>
            {mode === 'forgot' && (
              <div className="sp-field">
                <label className="sp-label">Account Email</label>
                <input type="email" className="sp-input" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            )}
            {mode !== 'forgot' && (
              <div className="sp-field">
                <label className="sp-label">Security Token</label>
                <input className="sp-input" required value={token} onChange={(e) => setToken(e.target.value)} />
              </div>
            )}
            {(mode === 'reset' || mode === 'invite') && (
              <div className="sp-field">
                <label className="sp-label">New Password</label>
                <input
                  type="password"
                  className="sp-input"
                  required
                  minLength={10}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
            )}
            <button type="submit" className="sp-btn sp-btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? 'Submitting...' : 'Submit'}
            </button>
          </form>
        )}

        <p className="sp-muted" style={{ marginTop: 16, textAlign: 'center' }}>
          Need a workspace? <Link to="/register" style={{ color: '#2563eb', fontWeight: 600 }}>Register business</Link>
        </p>
      </div>
    </div>
  );
}
