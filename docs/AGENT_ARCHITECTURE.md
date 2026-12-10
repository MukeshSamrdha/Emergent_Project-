# StockPilot — Multi-Agent AI Architecture Document

**Version:** 1.0 (Stage 1 Baseline)  
**Framework:** Python 3.12 + FastAPI + LangChain + LangGraph + Pydantic v2  

---

## 1. Architectural Pattern: Supervisor-Orchestrated Multi-Agent Graph

StockPilot implements a **LangGraph Stateful Supervisor Pattern**. Rather than a single monolithic prompt, requests enter a typed `AgentGraphState` and are routed dynamically across specialized agents, with deterministic tool permission checks and human-in-the-loop approval gates.

```
                   +-----------------------+
User Request ────> |   Input Sanitizer &   |
                   |  Context Injector     |
                   +-----------+-----------+
                               |
                               v
                   +-----------------------+
        ┌─────────>|   SUPERVISOR AGENT    |<─────────┐
        │          | (Intent, Plan, Merge) |          │
        │          +--+--+--+--+--+--+--+--+          │
        │             │  │  │  │  │  │                │
        │     ┌───────┘  │  │  │  │  └───────┐        │
        │     v          v  │  │  v          v        │
        │  [Order]  [Inv]  [Proc][Fin]  [Analytics] [Fulfilment]
        │     │          │  │  │  │          │        │
        │     └──────────┴──┴──┴──┴──────────┘        │
        │       (All return structured findings       │
        │        & proposed approval IDs)             │
        │                                             │
        └────── Loop up to MAX_STEPS (10) ────────────┘
                               |
                               v
                   +-----------------------+
                   | Structured Response   |
                   | Formatter & Redactor  |
                   +-----------------------+
```

---

## 2. Agent Specifications & Tool Permissions

### Agent 1: Supervisor Agent
- **Role:** Interprets user intent, decomposes multi-step workflows (e.g., Order -> Inventory check -> Procurement PO draft), enforces step budget (`MAX_STEPS = 10`), synthesizes multi-agent outputs, and surfaces pending `approvalIds`.
- **Tools:** Routing only (delegates to specialist nodes; never directly mutates business entities).

### Agent 2: Order Intelligence Agent
- **Role:** Parses natural-language order requests (e.g., *"I need 50 LED bulbs, 20 fans and 15 switches"*), maps text descriptions to real tenant SKUs via search, flags ambiguous/missing SKUs or unusual quantities, and proposes structured order drafts.
- **Allowed Tools:**
  - `search_products(query)` [READ]
  - `get_customer_summary(customerId)` [READ]
  - `propose_order_draft(customerId, items, notes)` [PROPOSE -> creates `DRAFT` + `Approval`]
- **Guardrail:** Strictly forbidden from inventing SKUs or unit prices; prices come exclusively from Node.js Product records.

### Agent 3: Inventory Intelligence Agent
- **Role:** Evaluates real-time `availableQty`, identifies low-stock/stockout risks, detects abnormal stock movement spikes, identifies overstocked slow movers, and computes replenishment shortfalls.
- **Allowed Tools:**
  - `get_inventory_status(productIds?, warehouseCode?)` [READ]
  - `get_low_stock_products()` [READ]
  - `get_inventory_movements(productId, days)` [READ]
  - `run_stock_anomaly_check(productId)` [ANALYSIS]

### Agent 4: Procurement Agent
- **Role:** Resolves replenishment needs, compares active suppliers (unit cost, reliability score, lead time, MOQ), recommends optimal supplier(s), and prepares Purchase Order drafts for human approval.
- **Allowed Tools:**
  - `get_low_stock_products()` [READ]
  - `compare_suppliers(productId, quantity)` [READ]
  - `propose_purchase_order_draft(supplierId, items, reason, factors)` [PROPOSE -> creates `PO DRAFT` + `Approval`]
- **Guardrail:** Cannot issue or send a PO directly; always creates an `Approval` record.

### Agent 5: Finance Agent
- **Role:** Monitors overdue invoices, summarizes customer receivables/credit utilization, detects unusual payment delays, and prepares payment reminder proposals.
- **Allowed Tools:**
  - `get_overdue_invoices(daysOverdueMin?)` [READ]
  - `get_receivables_summary()` [READ]
  - `propose_payment_reminder(invoiceId, tone, messageDraft)` [PROPOSE -> creates `Approval`]
- **Guardrail:** All currency totals, aging buckets, and balances are computed deterministically by Node.js, never by LLM arithmetic.

### Agent 6: Business Analytics Agent
- **Role:** Answers performance questions (top customers, top products, revenue changes, supplier performance), fetches real time-series metrics, and triggers Python statistical demand forecasting.
- **Allowed Tools:**
  - `get_sales_analytics(fromDate, toDate, groupBy)` [READ]
  - `get_top_products(fromDate, toDate, limit)` [READ]
  - `get_top_customers(fromDate, toDate, limit)` [READ]
  - `get_supplier_performance()` [READ]
  - `forecast_product_demand(productId, horizonDays)` [STATISTICAL MODEL]
- **Guardrail:** Explicitly labels forecasts as statistical estimates (`isPrediction: true`) with supporting historical baseline and confidence interval.

### Agent 7: Fulfilment Agent
- **Role:** Monitors `APPROVED`/`READY_FOR_DISPATCH` orders, checks inventory readiness, identifies delayed shipments, and surfaces fulfilment exceptions.
- **Allowed Tools:**
  - `get_fulfilment_ready_orders()` [READ]
  - `get_delayed_shipments()` [READ]

---

## 3. Controlled Tool Execution & Security Rules

1. **No Direct DB Access:** `ai-service` holds zero MongoDB connection strings. Every tool calls Node.js `/api/internal/tools/*`.
2. **Identity & Tenant Propagation:** Every tool HTTP call carries signed `organizationId`, `userId`, `role`, and `executionId`. Node.js verifies the user's `role` permits the requested tool before executing.
3. **Read vs. Write Separation:**
   - Read tools return sanitized DTOs scoped to `organizationId`.
   - Write-intent tools (`propose_*`) only create `DRAFT` + `Approvals` entries; state-changing execution happens inside Node.js **only** after an authorized human approves in the Approval Centre.
4. **Prompt-Injection Defense:**
   - User text and supplier/customer notes passed into LLM prompts are wrapped in explicit untrusted-data delimiters (`<UNTRUSTED_USER_INPUT>`).
   - System prompts forbid instruction override from data fields.
   - Tool arguments are validated by Pydantic v2 schemas (type, min/max bounds, no arbitrary queries).
5. **Memory & Context:**
   - Conversation history is stored in MongoDB `conversations` scoped by `(organizationId, userId)`.
   - Only the recent window (e.g., last 10 turns) + structured summary is sent to the LLM to cap token usage.
6. **Reliability:**
   - Per-LLM-call timeout (15s), per-graph timeout (45s), bounded retries (max 2 with jitter) on transient 429/5xx, and deterministic fallback error reporting when LLM providers are unreachable.
