import { useCallback, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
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

export default function ApprovalCentrePage() {
  const { notify } = useToast();

  const [approvals, setApprovals] = useState([]);
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [notesById, setNotesById] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/approvals', {
        params: { status: statusFilter || undefined, limit: 50 },
      });
      setApprovals(res.data.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  const handleDecision = async (id, action) => {
    try {
      await apiClient.post(`/approvals/${id}/${action}`, {
        reviewNotes: notesById[id] || '',
      });
      notify(`Proposal ${action === 'approve' ? 'approved & executed' : 'rejected'}`, 'success');
      loadApprovals();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Human-in-the-Loop Approval Centre"
        subtitle="Review, verify reasoning factors, and approve or reject AI-proposed Purchase Orders, Order Drafts, and Reminders."
      />

      <div className="sp-card" style={{ marginBottom: 16, display: 'flex', gap: 8 }}>
        {['PENDING', 'EXECUTED', 'REJECTED', ''].map((st) => (
          <button
            key={st || 'ALL'}
            type="button"
            className={`sp-btn sp-btn-sm ${statusFilter === st ? 'sp-btn-primary' : 'sp-btn-secondary'}`}
            onClick={() => setStatusFilter(st)}
          >
            {st || 'All'}
          </button>
        ))}
      </div>

      <ErrorBanner message={error} onRetry={loadApprovals} />

      {loading ? (
        <LoadingState />
      ) : approvals.length === 0 ? (
        <EmptyState title="No approvals in this view" description="AI agent proposals requiring human authorization will appear here." />
      ) : (
        <div className="sp-grid">
          {approvals.map((app) => (
            <article key={app._id} className="sp-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
                <div>
                  <span className="sp-badge sp-badge-info" style={{ marginRight: 8 }}>
                    {app.actionType.replaceAll('_', ' ')}
                  </span>
                  <strong>{app.title}</strong>
                </div>
                <StatusBadge status={app.status} />
              </div>

              <p style={{ margin: '0 0 10px' }}>{app.summary}</p>

              {(app.reasoningFactors || []).length > 0 && (
                <div style={{ marginBottom: 10 }}>
                  <div className="sp-label">Reasoning &amp; Data Factors</div>
                  <ul className="sp-muted" style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                    {app.reasoningFactors.map((f, i) => <li key={i}>{f}</li>)}
                  </ul>
                </div>
              )}

              <pre className="sp-mono" style={{ background: 'var(--bg-app)', padding: 10, borderRadius: 6, overflowX: 'auto', margin: '0 0 12px' }}>
                {JSON.stringify(app.proposedPayload, null, 2)}
              </pre>

              <div className="sp-muted" style={{ marginBottom: 10 }}>
                Proposed by {app.requestedByAgent} on {formatDate(app.createdAt)}
              </div>

              {app.status === 'PENDING' && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    className="sp-input"
                    style={{ maxWidth: 320 }}
                    placeholder="Optional review notes..."
                    value={notesById[app._id] || ''}
                    onChange={(e) => setNotesById((prev) => ({ ...prev, [app._id]: e.target.value }))}
                  />
                  <button type="button" className="sp-btn sp-btn-sm sp-btn-success" onClick={() => handleDecision(app._id, 'approve')}>
                    <Check size={14} />
                    Approve &amp; Execute
                  </button>
                  <button type="button" className="sp-btn sp-btn-sm sp-btn-danger" onClick={() => handleDecision(app._id, 'reject')}>
                    <X size={14} />
                    Reject
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
