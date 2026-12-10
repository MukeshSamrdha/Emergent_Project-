import { Link } from 'react-router-dom';
import { Activity, Bot, Boxes, ShieldCheck, ArrowRight } from 'lucide-react';

export default function LandingPage() {
  return (
    <div className="sp-container">
      <section className="sp-hero">
        <span className="sp-badge sp-badge-up" style={{ marginBottom: 16 }}>
          Stage 2 Foundation Active
        </span>
        <h1 className="sp-hero-title">
          Agentic AI-Powered Business Operations for Wholesale & Distribution
        </h1>
        <p className="sp-hero-subtitle">
          StockPilot unifies multi-tenant inventory ledgers, order-to-cash, procurement,
          invoicing, and fulfilment with a supervisor-orchestrated multi-agent AI system
          governed by human approvals.
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Link to="/status" className="sp-btn sp-btn-primary">
            <Activity size={16} />
            Inspect Live Service Health
            <ArrowRight size={16} />
          </Link>
        </div>
      </section>

      <section className="sp-grid sp-grid-3" style={{ paddingBottom: 56 }}>
        <article className="sp-card">
          <Boxes size={22} color="#2563eb" />
          <h3 style={{ margin: '12px 0 8px' }}>Deterministic Core ERP</h3>
          <p className="sp-muted" style={{ margin: 0 }}>
            Atomic stock reservations, immutable inventory ledger, order state machines,
            procurement workflows, and invoicing operate independently of AI availability.
          </p>
        </article>

        <article className="sp-card">
          <Bot size={22} color="#2563eb" />
          <h3 style={{ margin: '12px 0 8px' }}>LangGraph Multi-Agent Suite</h3>
          <p className="sp-muted" style={{ margin: 0 }}>
            Supervisor + 7 specialized agents execute schema-validated internal tools and
            route write proposals through an audited Approval Centre.
          </p>
        </article>

        <article className="sp-card">
          <ShieldCheck size={22} color="#2563eb" />
          <h3 style={{ margin: '12px 0 8px' }}>Tenant & Security Isolation</h3>
          <p className="sp-muted" style={{ margin: 0 }}>
            Argon2id credentials, rotating refresh tokens, 10-role RBAC, HMAC-signed
            internal service calls, and strict organization-scoped queries.
          </p>
        </article>
      </section>
    </div>
  );
}
