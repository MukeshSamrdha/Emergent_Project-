import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { fetchSystemHealth, fetchSystemReadiness } from '../api/client.js';

function StatusBadge({ status }) {
  if (status === 'up' || status === 'ready') {
    return (
      <span className="sp-badge sp-badge-up">
        <CheckCircle2 size={14} />
        {status.toUpperCase()}
      </span>
    );
  }
  if (status === 'degraded') {
    return (
      <span className="sp-badge sp-badge-degraded">
        <AlertTriangle size={14} />
        DEGRADED
      </span>
    );
  }
  return (
    <span className="sp-badge sp-badge-down">
      <XCircle size={14} />
      DOWN
    </span>
  );
}

export default function SystemStatusPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [health, setHealth] = useState(null);
  const [readiness, setReadiness] = useState(null);

  const loadDiagnostics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [healthRes, readyRes] = await Promise.all([
        fetchSystemHealth(),
        fetchSystemReadiness(),
      ]);
      setHealth(healthRes);
      setReadiness(readyRes);
    } catch (err) {
      setError(err.message || 'Failed to reach StockPilot backend API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDiagnostics();
  }, [loadDiagnostics]);

  const deps = readiness?.data?.dependencies || {};

  return (
    <div className="sp-container" style={{ paddingTop: 32, paddingBottom: 48 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 24,
        }}
      >
        <div>
          <h1 style={{ margin: '0 0 4px', fontSize: '1.5rem' }}>Platform Foundation Diagnostics</h1>
          <p className="sp-muted" style={{ margin: 0 }}>
            Live liveness and dependency readiness queried from the Core Backend API.
          </p>
        </div>
        <button
          type="button"
          className="sp-btn sp-btn-secondary"
          onClick={loadDiagnostics}
          disabled={loading}
        >
          <RefreshCw size={15} />
          {loading ? 'Checking...' : 'Refresh Status'}
        </button>
      </div>

      {error && (
        <div
          className="sp-card"
          style={{
            borderColor: '#fecaca',
            background: '#fef2f2',
            color: '#991b1b',
            marginBottom: 20,
          }}
        >
          <strong>Backend Connection Error:</strong> {error}
        </div>
      )}

      {!error && (
        <div className="sp-grid sp-grid-3">
          <div className="sp-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <strong>Core Backend API</strong>
              <StatusBadge status={health?.data?.status || 'down'} />
            </div>
            <div className="sp-muted">Environment: {health?.data?.environment || '-'}</div>
            <div className="sp-muted sp-mono" style={{ marginTop: 6 }}>
              Request ID: {health?.requestId || '-'}
            </div>
          </div>

          <div className="sp-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <strong>MongoDB</strong>
              <StatusBadge status={deps.mongodb?.status || 'down'} />
            </div>
            <div className="sp-muted">State: {deps.mongodb?.state || 'unknown'}</div>
            {deps.mongodb?.error && (
              <div className="sp-muted sp-mono" style={{ marginTop: 6 }}>
                {deps.mongodb.error}
              </div>
            )}
          </div>

          <div className="sp-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <strong>Redis / BullMQ</strong>
              <StatusBadge status={deps.redis?.status || 'down'} />
            </div>
            <div className="sp-muted">State: {deps.redis?.state || 'unknown'}</div>
            {deps.redis?.error && (
              <div className="sp-muted sp-mono" style={{ marginTop: 6 }}>
                {deps.redis.error}
              </div>
            )}
          </div>

          <div className="sp-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <strong>Python AI Service</strong>
              <StatusBadge status={deps.aiService?.status || 'down'} />
            </div>
            <div className="sp-muted">
              Service: {deps.aiService?.service || 'stockpilot-ai-service'}
            </div>
            {deps.aiService?.error && (
              <div className="sp-muted sp-mono" style={{ marginTop: 6 }}>
                {deps.aiService.error}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
