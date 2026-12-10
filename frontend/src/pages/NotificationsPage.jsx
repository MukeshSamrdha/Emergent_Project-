import { useCallback, useEffect, useState } from 'react';
import { CheckCheck } from 'lucide-react';
import { apiClient } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
  formatDate,
} from '../components/ui.jsx';

export default function NotificationsPage() {
  const { notify } = useToast();
  const [items, setItems] = useState([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/notifications', { params: { unreadOnly, limit: 100 } });
      setItems(res.data.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [unreadOnly]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const markRead = async (id) => {
    try {
      await apiClient.patch(`/notifications/${id}/read`);
      loadNotifications();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const markAllRead = async () => {
    try {
      await apiClient.post('/notifications/read-all');
      notify('All notifications marked as read', 'success');
      loadNotifications();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle="Real-time operational alerts for low stock, orders, PO approvals, overdue invoices, and shipments."
        actions={
          <>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
              <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />
              Unread Only
            </label>
            <button type="button" className="sp-btn sp-btn-secondary" onClick={markAllRead}>
              <CheckCheck size={15} />
              Mark All Read
            </button>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={loadNotifications} />

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState title="No notifications" description="You're all caught up." />
      ) : (
        <div className="sp-grid">
          {items.map((n) => (
            <div key={n._id} className="sp-card" style={{ opacity: n.isRead ? 0.72 : 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <StatusBadge status={n.severity} />
                  <strong>{n.title}</strong>
                </div>
                <span className="sp-muted">{formatDate(n.createdAt)}</span>
              </div>
              <p className="sp-muted" style={{ margin: '0 0 10px' }}>{n.message}</p>
              {!n.isRead && (
                <button type="button" className="sp-btn sp-btn-sm sp-btn-secondary" onClick={() => markRead(n._id)}>
                  Mark as Read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
