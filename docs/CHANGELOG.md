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
