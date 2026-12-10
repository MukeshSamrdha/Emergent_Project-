# StockPilot — Architectural Decision Records (DECISIONS.md)

**Version:** 1.0 (Stage 1 Baseline)  

---

## ADR-001: JavaScript (ES6+ ESM) for Frontend & Node.js Backend
- **Context:** Master prompt strictly requires React.js + Node.js/Express in JavaScript (no TypeScript for initial implementation).
- **Decision:** Use Node.js 22 native ESM (`"type": "module"`) for `backend/` and Vite + React 18 ESM for `frontend/`, paired with `Vitest` + `Supertest` for fast native ESM testing.
- **Consequences:** Clean module syntax across frontend and backend, strict Joi/Zod runtime payload validation compensates for static types.

## ADR-002: Zero Direct Database Access for Python AI Service
- **Context:** AI agents must never bypass RBAC, tenant isolation, or inventory/finance business rules.
- **Decision:** `ai-service` communicates exclusively with Node.js `/api/internal/tools/*` via HMAC-signed requests carrying the originating user's verified `organizationId`, `userId`, and `role`.
- **Consequences:** Slight internal HTTP hop latency, massively stronger security, single source of truth for validation and audit logs.

## ADR-003: Human-in-the-Loop Approval Gate via `Approvals` Collection
- **Context:** Agents propose POs, order confirmations, stock adjustments, and payment reminders, but must not execute irreversible commitments autonomously.
- **Decision:** Agent write-intent tools create `DRAFT` records + an `Approvals` document with payload hash and reasoning factors. Execution runs deterministically in Node.js only after explicit human approval.
- **Consequences:** Full auditability, deterministic execution, zero unapproved financial/inventory mutations.

## ADR-004: Argon2id + Short-Lived JWT + Rotating Refresh Cookie
- **Context:** High-security multi-tenant B2B SaaS requires strong credential protection and instant session revocation.
- **Decision:** Hash passwords with Argon2id; issue 15m JWT access tokens (kept in React memory) and 7d rotating refresh tokens in `HttpOnly` cookies tracked via SHA-256 hash in MongoDB `sessions`.
- **Consequences:** Immune to localStorage XSS token theft of long-lived sessions; supports token reuse detection and per-device session revocation.

## ADR-005: Immutable Inventory Ledger (`InventoryTransactions`)
- **Context:** Inventory balances must never drift or go negative under concurrent orders.
- **Decision:** Wrap stock mutations in MongoDB conditional atomic updates + ACID transactions, paired with append-only `InventoryTransactions` entries.
- **Consequences:** Requires MongoDB Replica Set (e.g., Atlas or single-node `rs0` in Docker/local) for multi-document transactions.

## ADR-006: Core ERP Independence from AI Service
- **Context:** LLM providers or Python services can experience outages or rate limits.
- **Decision:** Node.js ERP modules never depend on `ai-service`. AI calls use explicit timeouts and circuit/error handling returning graceful `503` degradations without impacting core workflows.
