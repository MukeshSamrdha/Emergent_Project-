# StockPilot — Changelog

All notable changes to StockPilot are documented in this file.

---

## [0.1.0] - 2026-12-10 — Stage 1: Requirements & Product Design
### Added
- Initialized `stockpilot` repository and `/docs` documentation suite.
- Defined complete product requirements (`PRD.md`) and software specifications (`SRS.md`).
- Designed multi-service architecture (`SYSTEM_ARCHITECTURE.md`), 25-collection MongoDB schema (`DATABASE_DESIGN.md`), REST & internal API contracts (`API_DOCUMENTATION.md`), LangGraph multi-agent architecture (`AGENT_ARCHITECTURE.md`), and deterministic business rules (`BUSINESS_LOGIC.md`).
- Documented security architecture (`SECURITY.md`), STRIDE/LLM threat model (`THREAT_MODEL.md`), ADRs (`DECISIONS.md`), testing strategy (`TESTING.md`), environment templates (`ENVIRONMENT_VARIABLES.md`), and stage tracking (`PROGRESS.md`).

---

## [0.2.0] - 2026-12-10 — Stage 2: Project Foundation
### Added
- Root configuration: `.gitignore`, `docker-compose.yml` (MongoDB `rs0`, Redis, `ai-service`, `backend`, `frontend`, `nginx`), and `nginx/nginx.conf` (blocking external `/api/internal/`).
- `backend/`: Express.js ESM foundation with Joi env validation, Pino logging with secret redaction, `X-Request-Id` correlation, Helmet, CORS allowlist, rate limiter, NoSQL operator key sanitizer, rawBody capture, HMAC-SHA256 internal auth middleware, graceful MongoDB & Redis managers, `/api/v1/health`, `/api/v1/ready`, and 8 Vitest/Supertest tests.
- `ai-service/`: Python 3.12 FastAPI foundation with Pydantic v2 settings, structlog JSON logging, HMAC header builder matching Node.js, `/health`, `/ready`, `pyproject.toml`, and 4 Pytest tests.
- `frontend/`: React 18 + Vite (pure JavaScript ESM) with custom CSS design system (`tokens.css`, `global.css`), Axios API client, `LandingPage`, and live `SystemStatusPage`.

---

## [0.3.0] - 2026-12-10 — Stage 3: Core Business Implementation (Backend Modules A–I)
### Added
- **Module A (Auth, RBAC & Tenancy):** `Organization`, `User`, `Session`, `Counter`, `AuditLog` models; Argon2id hashing; JWT + rotating `HttpOnly` refresh cookies with reuse-family revocation; brute-force lockout; email verification, password reset, invitations, 10-role permission matrix, and `Super Admin` tenant controls.
- **Modules C & D (Catalog, Inventory Ledger, CRM & Suppliers):** `Category`, `Product`, `Inventory`, `InventoryTransaction`, `Customer`, `Supplier`, `SupplierProduct` models; atomic conditional stock movement engine preventing negative stock; weighted supplier comparison; immutable inventory ledger.
- **Modules E & F (Orders & Procurement):** `Order`, `OrderItem`, `PurchaseOrder`, `PurchaseOrderItem` models; strict order state machine (`422` on invalid transitions); `Idempotency-Key` order creation; atomic reservation/release; replenishment shortfall calculation; PO approval and partial/full goods receipt updating supplier reliability.
- **Modules G, H, I & B (Finance, Shipments, Notifications, Dashboard):** `Invoice`, `Payment`, `Shipment`, `Notification` models; Razorpay order creation, server-side HMAC verification, and idempotent raw-body webhook handler; shipment dispatch/delivery stock deduction; real MongoDB Dashboard KPI & sales aggregations; BullMQ queue infrastructure (`src/workers/queues.js`).
- **Seed & Verification:** Multi-tenant seed script (`src/scripts/seed.js`) with 1 super-admin + 2 isolated businesses (32 products each + historical transactions); `partialFilterExpression` compound unique indexes on `Order` and `Payment`; 21/21 Vitest + Supertest integration tests passing against `MongoMemoryReplSet`.

---

## [0.4.0] - 2026-12-10 — Stage 4: Multi-Agent AI Implementation
### Added
- **Node.js AI Gateway, Internal Tools & Approval Engine:**
  - Models: `Conversation`, `AgentExecution`, `AgentToolCall`, `Approval`.
  - Controlled internal tool endpoints (`/api/internal/tools/*`) enforcing HMAC auth, tenant ownership, per-tool RBAC permissions, and `AgentToolCall` logging.
  - Approval Centre API (`/api/v1/approvals`) verifying payload hashes and executing approved POs, order drafts, payment reminders, and stock adjustments with `AGENT_APPROVED` audit logs.
  - AI Gateway (`/api/v1/ai`) with conversation memory, order-parse endpoint, execution trace viewer, demand forecasting proxy, and `503` graceful fallback when `ai-service` is down.
  - Dashboard KPI summary updated to include `pendingApprovalsCount` and recent `aiInsights`.
- **Python LangGraph Multi-Agent Service (`ai-service`):**
  - Compiled LangGraph `StateGraph` orchestrating `Supervisor`, `Order Intelligence`, `Inventory Intelligence`, `Procurement`, `Finance`, `Business Analytics`, and `Fulfilment` agents.
  - Prompt-injection detection & `<UNTRUSTED_USER_INPUT>` wrapping (`app/agents/security.py`), token-ranked SKU matching, and optional grounded LLM adapter (`app/agents/llm_adapter.py`) with graceful fallback.
  - NumPy statistical demand forecasting (explicit `is_prediction: True` & confidence intervals) and Modified Z-score (MAD) inventory anomaly detection (`app/analytics/forecasting.py`).
- **Verification:** 11/11 Python Pytest tests, 24/24 Backend Vitest tests, and live Node <-> Python end-to-end verification of the multi-agent order -> shortage -> supplier comparison -> PO draft -> approval workflow.

---

## [0.5.0] - 2026-12-10 — Stage 5: Frontend Integration (All 25 Pages)
### Added
- Built complete custom CSS design system (`src/styles/global.css` + `tokens.css`), responsive `AppShell` sidebar/topbar, reusable `ui.jsx` components (`PageHeader`, `StatusBadge`, `Modal`, `LoadingState`, `ErrorBanner`, `EmptyState`), `AuthContext`, and `ToastContext`.
- Upgraded Axios client (`src/api/client.js`) with in-memory Bearer token attachment and automatic `HttpOnly` cookie refresh retry interceptor.
- Implemented all 25 application views wired to live Stage 3 & Stage 4 APIs:
  - Public & Auth: `LandingPage`, `RegisterPage`, `LoginPage` (including forgot/reset password, invite acceptance, email verification, and quick demo logins), `OnboardingPage`, `SystemStatusPage`.
  - Core ERP: `DashboardPage` (Recharts AreaChart + date filters), `InventoryPage`, `ProductDetailsPage` (ledger, supplier comparison, AI demand forecast), `CustomersPage`, `SuppliersPage` (catalog mapping & comparison tool), `OrdersPage` (multi-line builder + AI parser), `OrderDetailsPage`, `ProcurementPage`, `PurchaseOrdersPage` (partial/full goods receipt), `FinancePage`, `InvoicesPage` (payments & Razorpay test order), `PaymentsPage`, `ShipmentsPage`, `ReportsPage` (Recharts BarChart + CSV export).
  - Agentic AI & Settings: `AiAssistantPage`, `AgentActivityPage`, `ApprovalCentrePage`, `NotificationsPage`, `UsersManagementPage` (incl. Super Admin tenant controls), `OrganizationSettingsPage` (incl. audit logs), `ProfileSecurityPage` (session revocation).
- Verified production Vite bundle (`npm run build`: 2,086 modules transformed cleanly).

---

## [0.6.0] - 2026-12-10 — Stage 6: Testing & Security Hardening
### Added
- `backend/tests/stage6.securityHardening.test.js`: Automated checks for expired JWT (`401 TOKEN_EXPIRED`), JSON body NoSQL `$` operator injection (`400`), cross-tenant Order/Invoice/PO access (`404`), invalid AI tool arguments (`400`), and spoofed Razorpay webhook signatures (`401`).
- `ai-service/tests/test_security_timeouts.py`: Verified `504 AGENT_TIMEOUT` enforcement when workflow exceeds `agent_timeout_seconds`.
- `frontend/e2e/stockpilot.spec.js` & `frontend/playwright.config.js`: Real Chromium E2E tests covering business registration -> onboarding -> dashboard, and login -> order creation -> AI PO draft -> Approval Centre execution -> Agent Activity Centre -> Invoices.

### Fixed
- Expanded default dev `CORS_ALLOWED_ORIGINS` (`backend/src/config/env.js` and `.env.example`) to include `http://127.0.0.1:5173` alongside `http://localhost:5173`, and changed CORS denial error to `403 AppError` (`backend/src/app.js`).
- Fixed `OrdersPage.jsx` default `<select>` state synchronization race condition when customer/product data loads after modal interaction.

---

## [0.7.0] - 2026-12-10 — Stage 7: Deployment & CI/CD Configuration
### Added
- `.github/workflows/ci.yml`: Automated CI pipeline running Backend Vitest (29 tests), Python AI Pytest (12 tests), and Frontend Vite build on every push/PR to `main`.
- `render.yaml`: Render Blueprint for `stockpilot-backend` and private `stockpilot-ai-service`.
- `frontend/vercel.json`: Vercel SPA routing rewrites and security headers.
- `nginx/nginx.prod.conf`: Production HTTPS/TLS + HSTS Nginx reverse proxy template.
- Hardened `backend/Dockerfile` and `ai-service/Dockerfile` to run as non-root `appuser`.
- Audited Git repository (zero `.env` files tracked) and verified static `dist/` production preview serving (`HTTP 200`).

---

## [1.0.0] - 2026-12-10 — Stage 8: Final Documentation & End-to-End Verification
### Added & Updated
- Finalized `README.md`, `USER_GUIDE.md`, `DEVELOPER_GUIDE.md`, `DEMO_GUIDE.md`, `SECURITY.md` (Section 8 security verification matrix), and `PROGRESS.md`.
- Verified complete 13-step demonstration workflow live against running services and confirmed all 20 documentation files in `/docs` are complete and up to date.

---

## [1.1.0] - 2026-12-10 — Production Cloud Deployment (Vercel + MongoDB Atlas)
### Deployed & Verified
- Provisioned and seeded live MongoDB Atlas (`cluster0.wvcg8rp.mongodb.net/stockpilot`) with multi-tenant demo workspaces (`Apex Electricals`, `Metro Hardware`, and `superadmin`).
- Deployed full-stack StockPilot (`frontend` Vite SPA, `backend` Node.js 22 container, and private `ai` Python 3.12 FastAPI/LangGraph container via private service binding) to **Vercel**: `https://stockpilot-nine-tawny.vercel.app` (`dpl_GsyLZYHnNCxKLNqA21PDBZuC4ogJ`, `READY`).
- Verified live production `/api/v1/health` (`200`), Argon2id login + `HttpOnly` refresh token rotation (`200`), live MongoDB Atlas dashboard KPIs (`200`), AI Assistant inventory chat (`COMPLETED`), and AI Order Parse -> Procurement PO draft (`WAITING_FOR_APPROVAL`).
- Updated `README.md`, `docs/DEPLOYMENT.md`, `docs/PROGRESS.md`, `docs/KNOWN_ISSUES.md`, and `docs/CHANGELOG.md` with verified live URL and Redis degradation note.
- Added sanitized session summary [AI_CHAT_TRANSCRIPT_SUMMARY.md](docs/AI_CHAT_TRANSCRIPT_SUMMARY.md) covering Stages 1–8 and live deployment verification.
