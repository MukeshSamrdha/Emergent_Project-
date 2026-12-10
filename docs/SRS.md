# StockPilot — Software Requirements Specification (SRS)

**Version:** 1.0 (Stage 1 Baseline)  

---

## 1. System Scope & Interfaces

StockPilot comprises five runtime subsystems:
1. **Web Client (`frontend`):** React 18 SPA (JavaScript ES6+, React Router, Axios, Context API, Recharts, Custom CSS).
2. **Core API & Worker (`backend`):** Node.js 22 + Express.js REST API + BullMQ background workers.
3. **AI Service (`ai-service`):** Python 3.12 + FastAPI + LangChain + LangGraph + Pydantic v2.
4. **Primary Datastore:** MongoDB (with Replica Set support for multi-document ACID transactions).
5. **Cache & Queue Broker:** Redis 7+.

External Integrations:
- **LLM Provider(s):** Configurable via env (`OPENAI_API_KEY` / `GEMINI_API_KEY` / compatible OpenAI-protocol endpoint).
- **Payment Gateway:** Razorpay (Test Mode initially) with HMAC signature verification.
- **Email Transport:** Nodemailer SMTP (configurable; Mailtrap/Ethereal/console transport in local dev).

---

## 2. Functional Requirements

### FR-AUTH: Authentication, Sessions & RBAC
- **FR-AUTH-01:** Users can register a new organization + owner account or accept an organization invitation.
- **FR-AUTH-02:** Passwords must be >= 10 characters with upper, lower, digit, and special character requirements, hashed via **Argon2id**.
- **FR-AUTH-03:** Login issues short-lived JWT access token (15 min) + opaque/JWT rotating refresh token (7 days) stored as SHA-256 hash in DB inside an `HttpOnly`, `SameSite=Lax/Strict`, `Secure` (prod) cookie.
- **FR-AUTH-04:** Refresh token reuse detection revokes the entire token family for that session.
- **FR-AUTH-05:** Email verification and password reset use single-use, cryptographically random tokens stored hashed with expiry (24h verification, 30m reset).
- **FR-AUTH-06:** Users can view and revoke active sessions; admins can deactivate user accounts (immediately invalidating sessions).
- **FR-AUTH-07:** Every protected endpoint validates JWT, checks user active status, verifies organization status, resolves `organizationId`, and checks granular RBAC permissions.

### FR-TENANT: Multi-Tenancy
- **FR-TENANT-01:** Every business entity document stores `organizationId` (indexed).
- **FR-TENANT-02:** `organizationId` is derived strictly from the authenticated user's verified session/membership—never trusted from client request body/query for tenant selection (except `SUPER_ADMIN` explicitly scoped admin endpoints).
- **FR-TENANT-03:** Cross-tenant document IDs must return `404 Not Found` or `403 Forbidden` consistently without leaking existence.

### FR-INV: Products & Inventory Ledger
- **FR-INV-01:** `(organizationId, sku)` must be unique.
- **FR-INV-02:** Inventory balances store `onHandQty`, `reservedQty`, and computed `availableQty = onHandQty - reservedQty`.
- **FR-INV-03:** Stock cannot go negative (`onHandQty >= 0`, `reservedQty >= 0`, `reservedQty <= onHandQty`).
- **FR-INV-04:** Concurrent stock updates use MongoDB atomic conditional updates (`findOneAndUpdate` with `$gte` guards) and/or multi-document transactions plus optimistic version checks (`__v`).
- **FR-INV-05:** Every inventory change creates an immutable `InventoryTransactions` record (`ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `RESERVATION`, `RELEASE`, `DEDUCTION`, `RETURN_RESTOCK`, `GOODS_RECEIPT`).
- **FR-INV-06:** Falling below `reorderThreshold` triggers a low-stock notification job (deduplicated per cooldown window).

### FR-CRM-SUP: Customers & Suppliers
- **FR-CRM-01:** Track customer contact info, GST/tax ID, credit limit, current outstanding balance, rating, and order/payment history.
- **FR-SUP-01:** Track suppliers and `SupplierProducts` join records (supplier SKU, unit cost, MOQ, lead time days, active flag, reliability score computed from on-time/complete PO receipts).
- **FR-SUP-02:** Supplier comparison endpoint ranks eligible suppliers for a product using deterministic weighted scoring (price, reliability, lead time, MOQ).

### FR-ORD: Orders
- **FR-ORD-01:** Enforce exact state machine:
  `DRAFT` -> `SUBMITTED` -> `VALIDATED` -> `APPROVED` -> `PROCESSING` -> `READY_FOR_DISPATCH` -> `SHIPPED` -> `DELIVERED`
  Plus `CANCELLED` (from pre-ship states) and `RETURNED` (from `DELIVERED` / `PARTIALLY_DELIVERED`), and `PARTIALLY_DELIVERED` where partial fulfilment applies.
- **FR-ORD-02:** Order pricing, line discounts, order discounts, and item/order taxes are computed server-side from authoritative Product records (or explicitly authorized overrides by Sales/Admin).
- **FR-ORD-03:** Approving/processing an order atomically reserves inventory; cancelling releases reservations; shipping/fulfilling deducts `onHandQty` and `reservedQty`.
- **FR-ORD-04:** Order creation supports an `Idempotency-Key` header to prevent duplicate orders on retries.

### FR-PROC: Procurement
- **FR-PROC-01:** Support purchase requisitions, supplier comparison, PO drafts, approval submission, approval/rejection, supplier confirmation, and full/partial goods receipt.
- **FR-PROC-02:** Goods receipt updates PO received quantities, creates `GOODS_RECEIPT` inventory transactions, updates supplier reliability metrics, and transitions PO (`APPROVED` -> `ORDERED` -> `CONFIRMED` -> `PARTIALLY_RECEIVED` -> `RECEIVED`).
- **FR-PROC-03:** AI-generated PO drafts enter `Approval` queue and require `BUSINESS_OWNER`, `BUSINESS_ADMIN`, or `PROCUREMENT_MANAGER` (within policy) approval before issuance.

### FR-FIN: Finance & Invoicing
- **FR-FIN-01:** Sequential organization-scoped invoice numbers (e.g., `INV-2026-00001`) generated atomically via counter document.
- **FR-FIN-02:** Track invoice subtotal, tax breakdown, discount, total, `amountPaid`, `balanceDue`, `dueDate`, and status (`DRAFT`, `ISSUED`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, `VOID`).
- **FR-FIN-03:** Scheduled BullMQ cron detects past-due invoices and marks them `OVERDUE`, triggering notifications.
- **FR-FIN-04:** Razorpay integration creates server-side payment orders; payment confirmation is valid ONLY upon server-side signature verification (`razorpay_signature`) or verified Razorpay webhook (`X-Razorpay-Signature`) with idempotency on `providerEventId`/`providerPaymentId`.
- **FR-FIN-05:** Never store card numbers, CVVs, or raw bank credentials.

### FR-FUL: Shipments & Delivery
- **FR-FUL-01:** Create shipments for `READY_FOR_DISPATCH` orders with driver name, vehicle/tracking info, and line items.
- **FR-FUL-02:** Track statuses (`PENDING_DISPATCH`, `DISPATCHED`, `IN_TRANSIT`, `DELIVERED`, `FAILED_DELIVERY`, `RETURNED`) synchronized with Order status.

### FR-AI: Multi-Agent System
- **FR-AI-01:** Asynchronous and interactive execution of LangGraph supervisor + 7 specialized agents.
- **FR-AI-02:** Agents invoke only registered tools exposed via authenticated internal Node.js endpoints (`X-Internal-Service-Token` + signed HMAC context containing `organizationId`, `userId`, `role`, `executionId`, `requestId`).
- **FR-AI-03:** Every tool call is validated via Pydantic (Python) and Joi/Zod (Node.js), checked for RBAC + tenant ownership, and logged to `AgentToolCalls`.
- **FR-AI-04:** Write/commit operations proposed by agents create `Approvals` records (`WAITING_FOR_APPROVAL`) instead of mutating live business state directly, except explicitly authorized non-destructive drafts.
- **FR-AI-05:** Enforce max agent iterations (e.g., 10 steps), per-execution timeout (45s), token budget caps, and graceful fallback when LLM APIs fail.

---

## 3. Non-Functional Requirements

| Category | Requirement |
| :--- | :--- |
| **Availability & Resilience** | Core ERP CRUD, orders, inventory, and invoicing operate 100% independently if `ai-service` or Redis cache is degraded (with appropriate job-queue fallback messaging). |
| **Performance** | Paginated list endpoints (`default limit=20, max=100`); compound MongoDB indexes on all tenant + filter queries; API p95 < 300ms for standard CRUD; AI tasks offloaded asynchronously when long-running. |
| **Security** | Argon2id, Helmet headers, strict CORS allowlist, express-rate-limit (auth & AI endpoints), NoSQL injection sanitization, XSS encoding/CSP, audit logging on all sensitive mutations. |
| **Observability** | Structured JSON logging (Pino/Winston in Node, structlog/logging in Python) with `requestId`, `organizationId`, `userId`, `executionId`. `/health` and `/ready` endpoints on both services. |
| **Maintainability** | Modular layers (Routes -> Validators -> Controllers -> Services -> Repositories/Models); 0 TypeScript in initial build; comprehensive automated test coverage across unit, API, AI, and E2E flows. |
