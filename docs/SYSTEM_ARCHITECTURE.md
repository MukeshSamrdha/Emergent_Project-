# StockPilot — System Architecture Document

**Version:** 1.0 (Stage 1 Baseline)  

---

## 1. High-Level Architecture

StockPilot follows a **modular multi-service architecture** separating presentation, deterministic transactional business logic, asynchronous background processing, and agentic AI orchestration.

```
+-----------------------------------------------------------------------+
|                         Client Browser (SPA)                          |
|   React 18 + React Router + Axios + Context API + Recharts + CSS3     |
+----------------------------------+------------------------------------+
                                   | HTTPS / REST JSON (+ HttpOnly Cookies)
                                   v
+-----------------------------------------------------------------------+
|                    Nginx Reverse Proxy (Production)                   |
|           TLS Termination, Rate Limiting, Static Asset Serving        |
+----------------------------------+------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------+
|                Node.js + Express.js Core Backend (Port 5000)          |
|  Middleware: RequestID, Helmet, CORS, RateLimit, Auth, RBAC, Tenant   |
|  Modules: Auth, Org, Products/Inventory, CRM, Suppliers, Orders,      |
|           Procurement, Finance/Razorpay, Shipments, Notifications,    |
|           Approvals, AuditLogs, AI Gateway & Internal Agent Tool API  |
+----+-----------------------+------------------------+-----------------+
     | Mongoose ODM          | ioredis / BullMQ       | Authenticated Internal HTTP
     |                       |                        | (HMAC / Service Token + Tenant Context)
     v                       v                        v
+-----------+        +---------------+       +--------------------------+
|  MongoDB  |        |     Redis     |       | Python FastAPI AI Service|
| (Primary  |        | Cache + Queue |       |        (Port 8000)       |
|  Store +  |        |  BullMQ Jobs: |       | LangGraph Supervisor +   |
|   ACID    |        | - AI Tasks    |       | 7 Specialized Agents +   |
|  Txns)    |        | - Emails      |       | Statistical Forecasting  |
+-----------+        | - Overdue Cron|       | + Pydantic Schemas       |
                     | - Low Stock   |       +------------+-------------+
                     +-------+-------+                    |
                             |                            | Controlled Tool Calls
                             +----(Background Worker)-----+--> Back to Node.js
                                                               /api/internal/tools/*
                                                          |
                                                          v (External HTTPS)
                                                 +------------------+
                                                 |  LLM Provider    |
                                                 | (OpenAI/Gemini)  |
                                                 +------------------+
```

---

## 2. Service Responsibilities & Boundaries

### 2.1 Frontend (`frontend/`)
- Renders the 25 application views using a custom Stripe/Linear-inspired CSS design system.
- Communicates **exclusively** with the Node.js backend via Axios (`/api/v1/*`).
- Never holds LLM keys, database URIs, or internal service tokens.
- Uses Axios interceptors to attach in-memory/state access tokens and transparently refresh expired access tokens via the `HttpOnly` refresh cookie.

### 2.2 Core Backend (`backend/`)
- **Single Source of Truth** for all business state, authentication, authorization, tenant scoping, validation, and financial/inventory math.
- Layered structure:
  - `routes/` -> `middleware/` (auth, RBAC, validation, idempotency, rate limits) -> `controllers/` (thin HTTP translation) -> `services/` (business rules & transactions) -> `models/` (Mongoose schemas & indexes).
- **AI Gateway (`/api/v1/ai/*`):** Authenticates the user, verifies tenant & RBAC permissions, creates an `AgentExecutions` record, dispatches work either directly (fast interactive query with timeout) or via BullMQ (`ai-workflows` queue), and streams/polls status to the frontend.
- **Internal Tool API (`/api/internal/tools/*`):** Accessible **only** by the Python AI Service using service-to-service authentication (`X-Internal-Signature` HMAC + timestamp + service token). Executes the exact same backend service layer methods with the originating user's `organizationId`, `userId`, and `role`.

### 2.3 Python AI Service (`ai-service/`)
- Stateless HTTP service built with FastAPI + Pydantic v2 + LangChain + LangGraph.
- **Zero direct MongoDB access** in production architecture: all business reads and draft/approval proposals go through Node.js Internal Tool APIs, ensuring 100% enforcement of tenant boundaries, RBAC, and business invariants.
- Hosts:
  - LangGraph Supervisor + 7 specialized agent nodes.
  - Tool wrappers with strict Pydantic input validation and prompt-injection guards.
  - Statistical forecasting & anomaly detection modules (Pandas / NumPy / statsmodels or SciPy linear/seasonal methods on series fetched via authorized tools).
- Reports execution trace steps (`AgentToolCalls` / step logs) back to Node.js for the Agent Activity Centre.

### 2.4 Redis & BullMQ (`backend/src/workers/`)
Queues:
1. `ai-tasks`: Long-running agent requests, weekly AI reports, demand forecasting runs.
2. `notifications`: In-app notification fan-out & email delivery with retries.
3. `finance-scheduler`: Recurring checks for overdue invoices & payment reminders.
4. `inventory-alerts`: Low-stock evaluation and deduplicated alert dispatch.

### 2.5 MongoDB
- Stores all domain collections with mandatory `organizationId` scoping on every tenant-owned document.
- Uses Mongoose schemas, compound indexes, and ACID multi-document sessions/transactions for atomic workflows (order reservation + order status, goods receipt + inventory ledger + PO update, payment application + invoice update).

---

## 3. Critical Request Flows

### 3.1 Interactive AI Request Flow (e.g., "Prepare a PO for low stock items")
1. User sends prompt to `POST /api/v1/ai/conversations/:id/messages`.
2. Node.js authenticates user, checks `AI_ASSISTANT_USE` permission, sanitizes input, appends user message to `Conversations`, creates `AgentExecutions` (`PENDING`), and enqueues or dispatches to `ai-service` (`/v1/agent/execute`).
3. `ai-service` transitions execution to `RUNNING`, runs LangGraph Supervisor -> routes to `Inventory Intelligence Agent` -> calls `get_low_stock_products` on Node `/api/internal/tools/inventory/low-stock`.
4. Supervisor routes to `Procurement Agent` -> calls `compare_suppliers` -> calls `propose_purchase_order_draft` on Node `/api/internal/tools/procurement/propose-po`.
5. Node.js validates draft data, creates a `PurchaseOrder` in `DRAFT` (or structured proposal payload) AND creates an `Approvals` record (`PENDING`), returning `approvalId`.
6. `ai-service` sets execution status to `WAITING_FOR_APPROVAL` (or `COMPLETED` with pending approval references) and returns structured explanation + factors.
7. User opens **Approval Centre** -> clicks Approve -> Node.js executes the authorized PO submission/issuance atomically, updates `Approvals`, updates `AgentExecutions`, and logs to `AuditLogs`.

### 3.2 Graceful Degradation When AI Service is Unavailable
- If `ai-service` times out or fails health checks, Node.js marks the `AgentExecutions` record `FAILED` with a structured user-safe error (`AI_SERVICE_UNAVAILABLE`) and returns `503` on AI endpoints.
- All ERP modules (orders, inventory, procurement, invoicing, shipments, dashboard metrics) remain 100% operational without any dependency on `ai-service`.
