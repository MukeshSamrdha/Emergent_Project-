import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Plus, Send } from 'lucide-react';
import { apiClient } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { ErrorBanner, LoadingState, PageHeader, StatusBadge } from '../components/ui.jsx';

const QUICK_PROMPTS = [
  'Which products are likely to run out next week?',
  'Show me my top five customers and summarize business performance.',
  'Which invoices are overdue?',
  'Prepare a purchase order for products below their reorder threshold.',
  'I need 50 LED bulbs, 20 fans and 15 switches.',
];

export default function AiAssistantPage() {
  const { notify } = useToast();

  const [conversations, setConversations] = useState([]);
  const [activeConv, setActiveConv] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadConversations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [convRes, custRes] = await Promise.all([
        apiClient.get('/ai/conversations'),
        apiClient.get('/customers?limit=50').catch(() => ({ data: { data: [] } })),
      ]);
      const list = convRes.data.data || [];
      setConversations(list);
      setCustomers(custRes.data.data || []);
      if (list[0] && !activeConv) {
        const detail = await apiClient.get(`/ai/conversations/${list[0]._id}`);
        setActiveConv(detail.data.data);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeConv]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  const selectConversation = async (id) => {
    try {
      const res = await apiClient.get(`/ai/conversations/${id}`);
      setActiveConv(res.data.data);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleNewConversation = async () => {
    try {
      const res = await apiClient.post('/ai/conversations', { title: 'Operations Assistant' });
      const created = res.data.data;
      setConversations((prev) => [created, ...prev]);
      setActiveConv(created);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleSend = async (textOverride = null) => {
    const msg = (textOverride ?? input).trim();
    if (!msg) return;
    setSending(true);
    setError('');
    try {
      let convId = activeConv?._id;
      if (!convId) {
        const created = await apiClient.post('/ai/conversations', { title: msg.slice(0, 48) });
        convId = created.data.data._id;
      }

      await apiClient.post(`/ai/conversations/${convId}/messages`, {
        message: msg,
        customerId: selectedCustomerId || null,
      });

      if (!textOverride) setInput('');
      await selectConversation(convId);
      const listRes = await apiClient.get('/ai/conversations');
      setConversations(listRes.data.data || []);
    } catch (err) {
      setError(err.message);
      notify(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="AI Business Assistant"
        subtitle="Conversational interface powered by Supervisor + 6 specialist LangGraph agents with real DB tool calls."
        actions={
          <button type="button" className="sp-btn sp-btn-primary" onClick={handleNewConversation}>
            <Plus size={15} />
            New Conversation
          </button>
        }
      />

      <ErrorBanner message={error} />

      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 16 }}>
        <aside className="sp-card" style={{ padding: 14, height: 'fit-content' }}>
          <div className="sp-label" style={{ marginBottom: 10 }}>Conversations</div>
          {loading ? (
            <p className="sp-muted">Loading...</p>
          ) : conversations.length === 0 ? (
            <p className="sp-muted">Send a message to start a session.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {conversations.map((c) => (
                <button
                  key={c._id}
                  type="button"
                  className={`sp-btn sp-btn-sm ${activeConv?._id === c._id ? 'sp-btn-primary' : 'sp-btn-secondary'}`}
                  style={{ justifyContent: 'flex-start', textAlign: 'left' }}
                  onClick={() => selectConversation(c._id)}
                >
                  {c.title}
                </button>
              ))}
            </div>
          )}
        </aside>

        <section className="sp-card" style={{ display: 'flex', flexDirection: 'column', minHeight: 500 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                className="sp-btn sp-btn-sm sp-btn-secondary"
                disabled={sending}
                onClick={() => handleSend(q)}
              >
                {q}
              </button>
            ))}
          </div>

          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
            {(activeConv?.messages || []).length === 0 ? (
              <div style={{ padding: 32, textAlign: 'center' }}>
                <Bot size={32} color="#2563eb" />
                <p className="sp-muted">Ask about low stock, overdue invoices, supplier performance, or paste an unstructured order.</p>
              </div>
            ) : (
              activeConv.messages.map((m, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: m.role === 'user' ? 'var(--color-primary-soft)' : 'var(--bg-app)',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <strong style={{ fontSize: '0.8rem', textTransform: 'uppercase' }}>{m.role}</strong>
                    {m.structuredData?.route && (
                      <span className="sp-muted sp-mono">{m.structuredData.route.join(' → ')}</span>
                    )}
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{m.content}</div>

                  {m.structuredData?.approvalIds?.length > 0 && (
                    <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <StatusBadge status="WAITING_FOR_APPROVAL" />
                      <Link to="/approvals" className="sp-btn sp-btn-sm sp-btn-primary">
                        Review {m.structuredData.approvalIds.length} Proposal(s) in Approval Centre →
                      </Link>
                    </div>
                  )}

                  {m.structuredData?.warnings?.length > 0 && (
                    <div className="sp-muted" style={{ color: '#b45309', marginTop: 6 }}>
                      Warnings: {m.structuredData.warnings.join(' | ')}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
          >
            {customers.length > 0 && (
              <select
                className="sp-select"
                style={{ maxWidth: 200 }}
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                title="Optional customer for order draft creation"
              >
                <option value="">Customer (optional)</option>
                {customers.map((c) => <option key={c._id} value={c._id}>{c.companyName}</option>)}
              </select>
            )}
            <input
              className="sp-input"
              style={{ flex: 1, minWidth: 220 }}
              placeholder="Ask StockPilot AI..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
            />
            <button type="submit" className="sp-btn sp-btn-primary" disabled={sending || !input.trim()}>
              <Send size={15} />
              {sending ? 'Thinking...' : 'Send'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
