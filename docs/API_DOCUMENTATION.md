# StockPilot — API Specification

**Version:** 1.0 (Stage 1 Baseline)  
**Base URL:** `/api/v1` (Public/Tenant REST API), `/api/internal` (Node <-> Python AI Internal API)  

---

## 1. Standard Conventions

### 1.1 Response Envelope
**Success:**
```json
{
  "success": true,
  "data": {},
  "meta": { "page": 1, "limit": 20, "total": 100, "totalPages": 5 },
  "requestId": "req_01J..."
}
```
**Error:**
```json
{
  "success": false,
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "Available stock (12) is less than requested quantity (50).",
    "details": []
  },
  "requestId": "req_01J..."
}
```

### 1.2 Standard HTTP Status Codes
`200 OK`, `201 Created`, `400 Bad Request` (`VALIDATION_ERROR`), `401 Unauthorized` (`AUTH_REQUIRED` / `TOKEN_EXPIRED`), `403 Forbidden` (`FORBIDDEN_ROLE` / `TENANT_ACCESS_DENIED`), `404 Not Found`, `409 Conflict` (`DUPLICATE_SKU` / `INSUFFICIENT_STOCK` / `IDEMPOTENCY_CONFLICT`), `422 Unprocessable Entity` (`INVALID_STATE_TRANSITION`), `429 Too Many Requests`, `500 Internal Server Error`, `503 Service Unavailable`.

---

## 2. Public & Tenant REST Endpoints (`/api/v1`)

### Health & System
- `GET /health` — Liveness probe (Node process).
- `GET /ready` — Readiness probe (MongoDB + Redis connectivity; AI service status reported non-fatally).

### Auth & Sessions (`/auth`)
- `POST /auth/register-business` — Create Organization + `BUSINESS_OWNER` + send verification email.
- `POST /auth/login` — Rate-limited; returns access token + sets `HttpOnly` refresh cookie.
- `POST /auth/refresh` — Rotates refresh token; detects token reuse.
- `POST /auth/logout` — Revokes active session & clears cookie.
- `POST /auth/verify-email` — Verifies token.
- `POST /auth/forgot-password` — Issues expiring reset token.
- `POST /auth/reset-password` — Resets password & revokes existing sessions.
- `GET /auth/sessions` — Lists current user's active sessions.
- `DELETE /auth/sessions/:sessionId` — Revokes a specific session.
- `GET /auth/me` — Current authenticated user + organization summary.

### Organizations & Users (`/organizations`, `/users`)
- `GET /organizations/current` — Get current org details & settings.
- `PATCH /organizations/current` — Update org profile, tax settings, thresholds (`OWNER`/`ADMIN`).
- `POST /organizations/onboarding` — Complete initial setup step.
- `GET /users` — List org users (paginated, filterable by role/status).
- `POST /users/invite` — Invite employee/supplier/retailer (`OWNER`/`ADMIN`).
- `POST /users/accept-invite` — Public endpoint to complete invited user setup.
- `PATCH /users/:id/role` — Change user role (`OWNER`/`ADMIN`).
- `PATCH /users/:id/status` — Activate/deactivate user (`OWNER`/`ADMIN`).
- `PATCH /users/me/profile` — Update own profile & password.
- `GET /super-admin/organizations` — `SUPER_ADMIN` tenant list & status toggle.

### Dashboard & Reports (`/dashboard`, `/reports`)
- `GET /dashboard/summary?from=&to=` — Aggregated KPIs: revenue, order counts, inventory valuation, low stock, overdue receivables, top products, supplier performance, recent activity, latest AI insights.
- `GET /reports/sales?from=&to=&groupBy=day|week|month`
- `GET /reports/inventory-valuation`
- `GET /reports/receivables-aging`
- `GET /reports/supplier-performance`

### Products & Inventory (`/categories`, `/products`, `/inventory`)
- `GET/POST /categories`, `PATCH/DELETE /categories/:id`
- `GET/POST /products`, `GET/PATCH/DELETE /products/:id`
- `GET /inventory` — Stock list with `onHandQty`, `reservedQty`, `availableQty`, low-stock filter.
- `GET /inventory/:productId/ledger` — Paginated `InventoryTransactions` history.
- `POST /inventory/adjust` — Audited manual stock adjustment (`ADJUSTMENT_IN`/`ADJUSTMENT_OUT`).
- `GET /inventory/low-stock` — Products at or below `reorderThreshold + safetyStock`.

### Customers & Suppliers (`/customers`, `/suppliers`)
- `GET/POST /customers`, `GET/PATCH /customers/:id`, `GET /customers/:id/orders`
- `GET/POST /suppliers`, `GET/PATCH /suppliers/:id`
- `GET/POST /suppliers/:id/products`, `PATCH /suppliers/:id/products/:spId`
- `GET /suppliers/compare?productId=&quantity=` — Deterministic supplier ranking.

### Orders (`/orders`)
- `GET /orders` — Paginated orders with status/customer/date filters.
- `POST /orders` — Create order (supports `Idempotency-Key` header).
- `GET /orders/:id` — Full order + items + shipments + invoices.
- `PATCH /orders/:id/status` — Validated state transition (`SUBMITTED`, `VALIDATED`, `APPROVED` [reserves stock], `PROCESSING`, `READY_FOR_DISPATCH`, `CANCELLED` [releases stock], `RETURNED`).

### Procurement (`/procurement`)
- `GET /procurement/recommendations` — Low-stock replenishment needs + best supplier options.
- `GET/POST /procurement/purchase-orders` — List or create PO draft.
- `GET /procurement/purchase-orders/:id`
- `POST /procurement/purchase-orders/:id/submit` — Submit for approval.
- `POST /procurement/purchase-orders/:id/approve` / `reject`
- `POST /procurement/purchase-orders/:id/confirm` — Supplier/Procurement confirmation + ETA.
- `POST /procurement/purchase-orders/:id/receive` — Full/partial goods receipt -> updates stock ledger + supplier reliability.

### Finance & Payments (`/invoices`, `/payments`)
- `GET/POST /invoices` — List or generate invoice from order.
- `GET /invoices/:id`, `POST /invoices/:id/void`, `POST /invoices/:id/remind`
- `GET /payments`, `POST /payments/manual` — Record bank/cash/cheque payment (idempotent).
- `POST /payments/razorpay/create-order` — Create Razorpay order server-side.
- `POST /payments/razorpay/verify` — Verify `razorpay_payment_id` + `razorpay_signature` server-side.
- `POST /payments/webhooks/razorpay` — Raw-body HMAC webhook handler (unauthenticated, signature-verified, idempotent).

### Shipments (`/shipments`)
- `GET/POST /shipments` — Create shipment for `READY_FOR_DISPATCH` order.
- `GET /shipments/:id`, `PATCH /shipments/:id/status` — Update `DISPATCHED`, `IN_TRANSIT`, `DELIVERED`, `FAILED_DELIVERY`.

### Notifications, Approvals, Audit & AI (`/notifications`, `/approvals`, `/audit-logs`, `/ai`)
- `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`
- `GET /approvals`, `GET /approvals/:id`, `POST /approvals/:id/approve`, `POST /approvals/:id/reject`
- `GET /audit-logs` — Paginated immutable audit log (`OWNER`/`ADMIN`/`FINANCE_MANAGER`).
- `GET/POST /ai/conversations`, `GET /ai/conversations/:id`, `POST /ai/conversations/:id/messages`
- `POST /ai/orders/parse` — Trigger Order Intelligence Agent on unstructured text.
- `GET /ai/executions`, `GET /ai/executions/:id` — Agent Activity Centre data (executions + tool calls).
- `GET /ai/forecasts/demand?productId=` — Demand forecast & reasoning factors.

---

## 3. Internal Node <-> Python AI Endpoints (`/api/internal`)

Protected by `verifyInternalServiceAuth`: verifies `X-Internal-Token`, `X-Internal-Timestamp` (<= 60s skew), and HMAC-SHA256 `X-Internal-Signature` over `timestamp + method + path + body + organizationId + userId + role`.

- `POST /api/internal/tools/inventory/query`
- `POST /api/internal/tools/inventory/low-stock`
- `POST /api/internal/tools/products/search`
- `POST /api/internal/tools/orders/list`
- `POST /api/internal/tools/orders/propose-draft` (creates `DRAFT` order + `Approval` if confirmation requested)
- `POST /api/internal/tools/suppliers/compare`
- `POST /api/internal/tools/procurement/propose-po` (creates `DRAFT` PO + `Approval` record)
- `POST /api/internal/tools/finance/overdue-invoices`
- `POST /api/internal/tools/finance/propose-reminder` (creates `Approval` record)
- `POST /api/internal/tools/analytics/sales-summary`
- `POST /api/internal/tools/analytics/sales-series` (for Python statistical forecasting)
- `POST /api/internal/tools/fulfilment/ready-orders`
- `POST /api/internal/tools/fulfilment/delayed-shipments`
- `POST /api/internal/executions/:executionId/log` — Appends `AgentToolCalls` & updates execution status.

---

## 4. Python AI Service Endpoints (`http://ai-service:8000`)

- `GET /health` / `GET /ready`
- `POST /v1/agent/execute` — Runs LangGraph Supervisor workflow for a given `executionId`, `organizationId`, `userId`, `role`, `message`, `history`.
- `POST /v1/analytics/forecast-demand` — Deterministic statistical demand forecast + anomaly scoring using historical series passed or fetched via authorized tool.
