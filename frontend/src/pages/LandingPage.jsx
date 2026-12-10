import { Link } from 'react-router-dom';
import { Activity, ArrowRight, Bot, Boxes, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function LandingPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="sp-container">
      <section className="sp-hero">
        <span className="sp-badge sp-badge-info" style={{ marginBottom: 14 }}>
          B2B SaaS · Multi-Tenant ERP · LangGraph Multi-Agent AI
        </span>
        <h1 className="sp-hero-title">
          Agentic AI-Powered Business Operations for Wholesale & Distribution
        </h1>
        <p className="sp-hero-subtitle">
          Replace fragmented spreadsheets and WhatsApp orders with one centralized,
          ledger-backed platform unifying inventory, orders, procurement, invoicing,
          fulfilment, and human-approved AI agents.
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {isAuthenticated ? (
            <Link to="/dashboard" className="sp-btn sp-btn-primary">
              Go to Dashboard
              <ArrowRight size={16} />
            </Link>
          ) : (
            <>
              <Link to="/register" className="sp-btn sp-btn-primary">
                Register Business
                <ArrowRight size={16} />
              </Link>
              <Link to="/login" className="sp-btn sp-btn-secondary">
                Sign In / Demo Workspace
              </Link>
            </>
          )}
          <Link to="/status" className="sp-btn sp-btn-secondary">
            <Activity size={16} />
            System Health
          </Link>
        </div>
      </section>

      <section className="sp-grid sp-grid-3" style={{ marginBottom: 40 }}>
        <article className="sp-card">
          <Boxes size={22} color="#2563eb" />
          <h3 style={{ margin: '12px 0 6px' }}>Atomic Inventory Ledger</h3>
          <p className="sp-muted" style={{ margin: 0 }}>
            Deterministic Available = On-Hand − Reserved balances, ACID reservations,
            negative-stock prevention, and immutable transaction logs.
          </p>
        </article>

        <article className="sp-card">
          <Bot size={22} color="#2563eb" />
          <h3 style={{ margin: '12px 0 6px' }}>7-Agent LangGraph Orchestration</h3>
          <p className="sp-muted" style={{ margin: 0 }}>
            Supervisor delegates across Order, Inventory, Procurement, Finance,
            Analytics, and Fulfilment agents—always gated by Approval Centre.
          </p>
        </article>

        <article className="sp-card">
          <ShieldCheck size={22} color="#2563eb" />
          <h3 style={{ margin: '12px 0 6px' }}>Enterprise Security & Tenancy</h3>
          <p className="sp-muted" style={{ margin: 0 }}>
            Strict organization isolation, Argon2id hashing, rotating refresh tokens,
            10-role RBAC, and Razorpay HMAC webhook verification.
          </p>
        </article>
      </section>

      <section className="sp-card" style={{ marginBottom: 48 }}>
        <h3 style={{ margin: '0 0 8px' }}>Seeded Demo Workspaces (Local Dev)</h3>
        <p className="sp-muted" style={{ margin: '0 0 12px' }}>
          Two independent businesses are pre-seeded to demonstrate multi-tenant isolation and
          the 13-step AI procurement workflow (password: <span className="sp-mono">DemoUser@2026!</span>).
        </p>
        <div className="sp-grid sp-grid-3">
          <div>
            <strong>Apex Electricals (Tenant A)</strong>
            <div className="sp-muted sp-mono">owner@apex.stockpilot.local</div>
          </div>
          <div>
            <strong>Metro Hardware (Tenant B)</strong>
            <div className="sp-muted sp-mono">owner@metro.stockpilot.local</div>
          </div>
          <div>
            <strong>Platform Super Admin</strong>
            <div className="sp-muted sp-mono">superadmin@stockpilot.local</div>
          </div>
        </div>
      </section>
    </div>
  );
}
