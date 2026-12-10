import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { ErrorBanner, LoadingState, PageHeader, formatDate } from '../components/ui.jsx';

export default function ProfileSecurityPage() {
  const { user, refreshProfile } = useAuth();
  const { notify } = useToast();

  const [profile, setProfile] = useState({
    firstName: user?.firstName || '',
    lastName: user?.lastName || '',
    phone: user?.phone || '',
    currentPassword: '',
    newPassword: '',
  });
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/auth/sessions');
      setSessions(res.data.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        firstName: profile.firstName,
        lastName: profile.lastName,
        phone: profile.phone,
      };
      if (profile.newPassword) {
        payload.currentPassword = profile.currentPassword;
        payload.newPassword = profile.newPassword;
      }
      await apiClient.patch('/users/me/profile', payload);
      await refreshProfile();
      setProfile((p) => ({ ...p, currentPassword: '', newPassword: '' }));
      notify('Profile & security updated', 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const revokeSession = async (sessionId) => {
    try {
      await apiClient.delete(`/auth/sessions/${sessionId}`);
      notify('Session revoked', 'success');
      loadSessions();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Profile & Security Settings"
        subtitle="Update personal details, rotate your password, and revoke active refresh sessions."
      />

      <ErrorBanner message={error} onRetry={loadSessions} />

      <form className="sp-card" style={{ marginBottom: 20, maxWidth: 640 }} onSubmit={handleSaveProfile}>
        <div className="sp-grid sp-grid-2">
          <div className="sp-field">
            <label className="sp-label">First Name</label>
            <input className="sp-input" required value={profile.firstName} onChange={(e) => setProfile({ ...profile, firstName: e.target.value })} />
          </div>
          <div className="sp-field">
            <label className="sp-label">Last Name</label>
            <input className="sp-input" required value={profile.lastName} onChange={(e) => setProfile({ ...profile, lastName: e.target.value })} />
          </div>
        </div>
        <div className="sp-field">
          <label className="sp-label">Phone</label>
          <input className="sp-input" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
        </div>
        <div className="sp-grid sp-grid-2">
          <div className="sp-field">
            <label className="sp-label">Current Password (only to change)</label>
            <input type="password" className="sp-input" value={profile.currentPassword} onChange={(e) => setProfile({ ...profile, currentPassword: e.target.value })} />
          </div>
          <div className="sp-field">
            <label className="sp-label">New Password</label>
            <input type="password" minLength={10} className="sp-input" value={profile.newPassword} onChange={(e) => setProfile({ ...profile, newPassword: e.target.value })} />
          </div>
        </div>
        <button type="submit" className="sp-btn sp-btn-primary">Update Profile</button>
      </form>

      <div className="sp-card sp-table-wrap">
        <h3 style={{ margin: '0 0 12px' }}>Active Sessions</h3>
        {loading ? (
          <LoadingState />
        ) : (
          <table className="sp-table">
            <thead>
              <tr>
                <th>Created</th>
                <th>Expires</th>
                <th>User Agent</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td>{formatDate(s.createdAt)}</td>
                  <td>{formatDate(s.expiresAt)}</td>
                  <td className="sp-muted">{s.userAgent || 'Browser / API'}</td>
                  <td>
                    <button type="button" className="sp-btn sp-btn-sm sp-btn-danger" onClick={() => revokeSession(s.id)}>
                      Revoke
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
