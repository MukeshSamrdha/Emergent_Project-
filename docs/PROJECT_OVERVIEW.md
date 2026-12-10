# StockPilot — Project Overview

**Project Name:** StockPilot  
**Tagline:** Agentic AI-Powered Business Operations Platform  
**Category:** B2B SaaS / ERP / Agentic AI / Business Automation  
**Current Stage:** Stage 1 — Requirements & Product Design  

---

## 1. Vision & Business Problem

Wholesale distributors, retail supply businesses, and inventory-intensive SMEs frequently run core daily operations across fragmented spreadsheets, messaging apps, manual PDFs, phone calls, and disconnected accounting tools. This fragmentation causes:

- **Inventory mismatches** between physical warehouse stock and recorded balances.
- **Overstocking and stockouts** due to lack of real-time reservation tracking and demand visibility.
- **Delayed order processing** from unstructured customer messages (e.g., WhatsApp/email text orders) requiring manual SKU matching.
- **Suboptimal procurement** caused by ad-hoc supplier selection without comparing historical reliability, lead times, MOQ, and landed price.
- **Poor financial visibility** and delayed collections from unmonitored overdue invoices.
- **Uncoordinated fulfilment** across warehouse picking, dispatch, and delivery tracking.

**StockPilot** unifies inventory, order management, procurement, invoicing/payments, fulfilment, and business analytics in a multi-tenant B2B SaaS platform—augmented by a supervisor-orchestrated multi-agent AI system that assists operators, automates structured workflows, and enforces human-in-the-loop approval for high-impact actions.

---

## 2. Core Design Principles

1. **Deterministic Core ERP:** All business rules, inventory arithmetic, order state transitions, tax/invoice math, and tenant isolation execute deterministically in the Node.js/Express backend and MongoDB. Core business operations must continue functioning even if the Python AI service or LLM provider is unavailable.
2. **Strict Multi-Tenant Isolation:** Every business organization operates in a logically isolated tenant boundary enforced at the middleware, service, database query, cache key, and AI tool execution layers.
3. **Human-in-the-Loop AI Governance:** AI agents propose drafts (order drafts, purchase order drafts, payment reminders, dispatch plans) via controlled backend tools and never execute irreversible financial, inventory-mutating, or external-facing commitments without explicit authorized human approval.
4. **Zero-Trust Tooling for Agents:** AI agents have no direct database connections or arbitrary shell/HTTP access. Every agent capability is exposed as a schema-validated, RBAC-checked, tenant-scoped internal API tool with full audit logging.
5. **Production Orientation:** Built with structured logging, request IDs, idempotency keys, background job queues (Redis/BullMQ), automated test suites, Docker deployment definitions, and CI/CD pipelines.

---

## 3. Scope & Target Users

### Target Customers
- Small and medium-sized wholesale distributors.
- Retail supply and B2B distribution companies.
- Inventory-intensive trading businesses managing multi-supplier procurement and multi-retailer sales.

### User Roles (10)
1. `SUPER_ADMIN` — Platform operator (tenant oversight, system health, no unauthorized tampering with business workflows).
2. `BUSINESS_OWNER` — Full tenant authority, billing/settings, high-value approvals.
3. `BUSINESS_ADMIN` — User/role management, operational configuration, approvals.
4. `INVENTORY_MANAGER` — Products, categories, warehouses, stock adjustments, reorder rules.
5. `PROCUREMENT_MANAGER` — Suppliers, RFQs/comparisons, purchase orders, goods receipt.
6. `FINANCE_MANAGER` — Invoices, payments, credit limits, reminders, financial reports.
7. `SALES_EMPLOYEE` — Customers, order creation/validation, order tracking.
8. `WAREHOUSE_EMPLOYEE` — Picking, packing, goods receipt confirmation, shipments/dispatch.
9. `SUPPLIER` — External vendor portal scope (view assigned POs, confirm/update lead times).
10. `RETAILER` — External B2B customer portal scope (submit orders, view invoices, make payments, track shipments).

---

## 4. Phased Implementation Roadmap

| Stage | Name | Key Deliverables | Status |
| :--- | :--- | :--- | :--- |
| **Stage 1** | Requirements & Product Design | PRD, SRS, System Architecture, DB Schema, API Spec, Agent Architecture, Security & Threat Model, Docs baseline | In Progress |
| **Stage 2** | Project Foundation | Monorepo layout, React Vite app, Express API skeleton, FastAPI AI skeleton, MongoDB & Redis connections, Docker Compose, logging, error handling, health checks | Planned |
| **Stage 3** | Core Business Implementation | Auth/RBAC/Tenancy, Org onboarding, Products & Inventory ledger, Customers & Suppliers, Orders, Procurement, Finance/Razorpay, Shipments, Notifications, Seed script | Planned |
| **Stage 4** | Multi-Agent AI Implementation | LangGraph Supervisor + 7 specialized agents, controlled tool registry, Pydantic schemas, async BullMQ orchestration, Approval Centre, Agent Activity Centre, Forecasting/Analytics | Planned |
| **Stage 5** | Frontend Integration | All 25 SaaS pages connected to live APIs, custom CSS design system, Recharts dashboards, loading/error/empty states, responsive UI | Planned |
| **Stage 6** | Testing & Security Hardening | Unit, integration, Supertest API, Pytest AI, Playwright E2E tests, tenant isolation & security verification, bug fixes | Planned |
| **Stage 7** | Deployment | Production Dockerfiles, Nginx config, CI/CD GitHub Actions, cloud hosting setup & live verification | Planned |
| **Stage 8** | Final Documentation & Demo | Finalized guides, test/security reports, end-to-end demo walkthrough verification | Planned |

---

## 5. Documentation Map (`/docs`)

| Document | Purpose |
| :--- | :--- |
| `PROJECT_OVERVIEW.md` | Vision, objectives, scope, roadmap |
| `PRD.md` | Product requirements, personas, user journeys, acceptance criteria |
| `SRS.md` | Functional & non-functional software requirements |
| `SYSTEM_ARCHITECTURE.md` | Service topology, communication protocols, async flows |
| `DATABASE_DESIGN.md` | MongoDB collections, schemas, indexes, relationships, transactions |
| `API_DOCUMENTATION.md` | REST endpoints, internal AI endpoints, error codes, contracts |
| `AGENT_ARCHITECTURE.md` | Supervisor + 7 agents, LangGraph state machine, tool registry, memory |
| `BUSINESS_LOGIC.md` | State machines, deterministic formulas, edge cases |
| `SECURITY.md` | Auth, RBAC, tenancy, API/DB/AI/payment controls |
| `THREAT_MODEL.md` | STRIDE/OWASP/Agentic threat vectors and mitigations |
| `TESTING.md` | Test strategy, matrix, execution results |
| `DEPLOYMENT.md` | Local, Docker, and cloud deployment procedures |
| `ENVIRONMENT_VARIABLES.md` | Env variable reference across all services |
| `CHANGELOG.md` | Chronological change log |
| `DECISIONS.md` | Architectural Decision Records (ADRs) |
| `KNOWN_ISSUES.md` | Known limitations, environment gaps, pending fixes |
| `USER_GUIDE.md` | Operator manual by role |
| `DEVELOPER_GUIDE.md` | Repo structure, conventions, local workflows |
| `DEMO_GUIDE.md` | End-to-end 13-step demonstration scenario |
| `PROGRESS.md` | Stage-by-stage checklist and session continuity tracker |
