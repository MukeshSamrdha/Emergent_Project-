import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
  formatDate,
} from '../components/ui.jsx';

export default function AgentActivityPage() {
  const { notify } = useToast();
  const [executions, setExecutions] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadExecutions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/ai/executions?limit=50');
      setExecutions(res.data.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadExecutions();
  }, [loadExecutions]);

  const inspectExecution = async (id) => {
    try {
      const res = await apiClient.get(`/ai/executions/${id}`);
      setSelected(res.data.data);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Agent Activity Centre"
        subtitle="Full observability into LangGraph execution routes, controlled tool calls, timing, and errors."
      />

      <ErrorBanner message={error} onRetry={loadExecutions} />

      {loading ? (
        <LoadingState />
      ) : executions.length === 0 ? (
        <EmptyState title="No agent executions yet" description="Run a query in AI Assistant to observe multi-agent activity." />
      ) : (
        <div className="sp-card sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Agent Route</th>
                <th>Task</th>
                <th>Initiated By</th>
                <th>Status</th>
                <th>Inspect</th>
              </tr>
            </thead>
            <tbody>
              {executions.map((ex) => (
                <tr key={ex._id}>
                  <td className="sp-muted">{formatDate(ex.createdAt)}</td>
                  <td className="sp-mono">{(ex.supervisorRoute || [ex.agentName]).join(' → ')}</td>
                  <td>{ex.taskDescription}</td>
                  <td className="sp-muted">{ex.userId?.email || '-'}</td>
                  <td><StatusBadge status={ex.status} /></td>
                  <td>
                    <button type="button" className="sp-btn sp-btn-sm sp-btn-secondary" onClick={() => inspectExecution(ex._id)}>
                      Tool Trace
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={Boolean(selected)} title="Agent Execution & Tool Trace" onClose={() => setSelected(null)}>
        {selected && (
          <div>
            <div style={{ marginBottom: 12 }}>
              <StatusBadge status={selected.status} />{' '}
              <span className="sp-mono sp-muted">{(selected.supervisorRoute || []).join(' → ')}</span>
            </div>
            {selected.errorMessage && (
              <div className="sp-alert-error">{selected.errorMessage}</div>
            )}
            <h4 style={{ margin: '12px 0 8px' }}>Tool Calls ({(selected.toolCalls || []).length})</h4>
            <div className="sp-table-wrap">
              <table className="sp-table">
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>Tool</th>
                    <th>Status</th>
                    <th>Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {(selected.toolCalls || []).map((tc) => (
                    <tr key={tc._id}>
                      <td className="sp-mono">{tc.agentName}</td>
                      <td className="sp-mono">{tc.toolName}</td>
                      <td><StatusBadge status={tc.status} /></td>
                      <td>{tc.durationMs} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
