# StockPilot — Product Requirements Document (PRD)

**Version:** 1.0 (Stage 1 Baseline)  
**Product:** StockPilot — Agentic AI-Powered Business Operations Platform  

---

## 1. Product Objectives

1. Eliminate spreadsheet- and chat-based operational blind spots for wholesale/distribution SMEs.
2. Provide real-time, ledger-backed inventory accuracy with deterministic stock reservation and negative-stock prevention.
3. Unify the order-to-cash (O2C) and procure-to-pay (P2P) lifecycles in one multi-tenant workspace.
4. Embed a governed multi-agent AI system capable of parsing unstructured orders, detecting stock/revenue anomalies, comparing suppliers, drafting purchase orders, tracking overdue receivables, and coordinating fulfilment—always subject to human approval where impact requires it.

---

## 2. User Personas & Journeys

### Persona 1: Business Owner / Business Admin (e.g., Apex Electricals Pvt Ltd)
- **Goals:** Monitor revenue, cash flow, stock health, and approve AI-recommended POs or large orders quickly.
- **Key Journeys:**
  - Registers business -> completes Organization Onboarding (tax profile, currency, warehouse, invite team).
  - Reviews KPI dashboard (revenue, pending orders, low stock, overdue invoices, AI insights).
  - Opens Approval Centre -> reviews Procurement Agent's recommended PO (supplier, price, reliability, delivery ETA) -> approves/modifies/rejects.
  - Queries AI Assistant: *"Why did revenue decline this month?"* or *"Prepare a PO for products below reorder threshold."*

### Persona 2: Inventory & Warehouse Manager
- **Goals:** Zero stockouts on fast movers, accurate warehouse counts, fast goods receipt and dispatch.
- **Key Journeys:**
  - Manages product catalog, SKUs, barcodes, reorder thresholds, and warehouse locations.
  - Performs audited stock adjustments (damage, cycle count) recorded in `InventoryTransactions`.
  - Receives goods against approved Purchase Orders (full or partial receipt), automatically updating stock ledger.
  - Creates shipments, assigns drivers, updates dispatch and delivery confirmation.

### Persona 3: Procurement Manager
- **Goals:** Source from the best supplier on price, MOQ, lead time, and reliability.
- **Key Journeys:**
  - Links suppliers to products with unit prices, MOQ, and lead times.
  - Reviews low-stock alerts / Procurement Agent supplier comparisons.
  - Creates or refines Purchase Order drafts and submits for owner/admin approval.

### Persona 4: Finance Manager
- **Goals:** Accurate invoicing, timely collections, zero unverified payment entries.
- **Key Journeys:**
  - Generates invoices from approved/fulfilled orders with deterministic tax & discount calculations.
  - Tracks due dates, overdue invoices, and partial/full payments (manual bank reference + Razorpay test mode).
  - Reviews Finance Agent payment reminder drafts and approves dispatch.

### Persona 5: Sales Employee & Retailer (Customer)
- **Goals:** Fast, error-free order submission and transparent tracking.
- **Key Journeys:**
  - Retailer submits an order (via structured form or free-text parsed by Order Intelligence Agent, e.g., *"I need 50 LED bulbs, 20 fans and 15 switches"*).
  - Sales validates pricing/credit limit and reserves inventory.
  - Retailer views order status, invoices, and pays online or tracks shipment.

### Persona 6: Supplier
- **Goals:** Clear PO visibility and delivery confirmation.
- **Key Journeys:**
  - Views Purchase Orders issued to their linked supplier entity within the tenant, confirms receipt and expected delivery date.

### Persona 7: Super Admin
- **Goals:** Platform health, tenant provisioning oversight, abuse prevention.
- **Key Journeys:**
  - Views tenant list, aggregate platform metrics, service health, and can suspend/reactivate organizations without reading confidential operational internals unnecessarily.

---

## 3. Core Functional Modules (A–I)

| Module | Name | Core Capabilities |
| :--- | :--- | :--- |
| **A** | Auth & Organization Management | Business & user registration, Argon2id hashing, email verification, password reset, JWT + rotating refresh tokens, RBAC (10 roles), invitations, session revocation, account deactivation |
| **B** | Business Dashboard | Real-time DB aggregations: total/monthly revenue, order counts by state, inventory valuation, low-stock count, outstanding/overdue receivables, supplier performance, top products, activity feed, AI insights, date filters |
| **C** | Product & Inventory Management | Categories, SKUs (org-unique), barcodes, pricing/tax, warehouse locations, deterministic `available = onHand - reserved`, atomic reservation/release/deduction/restoration, immutable `InventoryTransactions` ledger, low-stock alerts |
| **D** | Customer & Supplier Management | Customer profiles, credit limits, outstanding balances, order/payment history, ratings; Supplier profiles, product catalog mapping, lead times, MOQs, reliability scores, multi-supplier comparison |
| **E** | Order Management | Full lifecycle (`DRAFT` -> `SUBMITTED` -> `VALIDATED` -> `APPROVED` -> `PROCESSING` -> `READY_FOR_DISPATCH` -> `SHIPPED` -> `DELIVERED` + `CANCELLED` / `RETURNED`), strict state transition guard, discounts/taxes, partial fulfilment, stock reservation |
| **F** | Procurement Management | Purchase requisitions, supplier comparison, PO drafts, approval workflow, supplier confirmation, full/partial goods receipt updating inventory ledger |
| **G** | Finance & Invoicing | Auto-numbered invoices, tax/discount math, payment recording, Razorpay test-mode checkout + server-side webhook signature verification, idempotency, overdue detection, payment reminders, financial reports |
| **H** | Delivery & Fulfilment | Shipments, driver assignment, dispatch records, delivery status tracking, delivery confirmation, failed delivery handling |
| **I** | Notifications | In-app notification center + email notifications (SMTP/dev preview) for low stock, orders, PO approvals, overdue invoices, payments, dispatch/delivery, AI recommendations |

---

## 4. Agentic AI Product Requirements

1. **Conversational AI Assistant:** Embedded in the dashboard with tenant-scoped conversation history, structured explanations, clear separation of historical facts vs. forecasts, and inline approval cards.
2. **Multi-Agent Orchestration (7 Agents):**
   - `Supervisor Agent`
   - `Order Intelligence Agent`
   - `Inventory Intelligence Agent`
   - `Procurement Agent`
   - `Finance Agent`
   - `Business Analytics Agent`
   - `Fulfilment Agent`
3. **Agent Activity Centre:** Live/historical visibility into every execution (`PENDING`, `RUNNING`, `WAITING_FOR_APPROVAL`, `COMPLETED`, `FAILED`, `CANCELLED`), tools invoked, arguments/results, errors, retries, and timing.
4. **Approval Centre:** Unified human-in-the-loop queue where authorized users inspect agent-proposed actions (e.g., PO creation, payment reminder dispatch, order draft confirmation), view supporting data/reasoning, and approve, modify, or reject with full audit trail.
5. **Advanced AI Capabilities:**
   - Demand forecasting (Python statistical/time-series methods on historical sales, explicitly labeled as estimates with confidence/factors).
   - Intelligent reorder recommendations.
   - Multi-factor supplier ranking (price, reliability, lead time).
   - Anomaly detection on inventory movements & payment delays.
   - Natural-language business analytics & weekly report generation.

---

## 5. Frontend Page Inventory (25 Pages)

1. Landing Page (`/`)
2. Registration (`/register`)
3. Login (`/login`) + Forgot/Reset Password & Email Verification flows
4. Organization Onboarding (`/onboarding`)
5. Main Dashboard (`/dashboard`)
6. Inventory (`/inventory`)
7. Product Details (`/inventory/products/:id`)
8. Customers (`/customers`)
9. Suppliers (`/suppliers`)
10. Orders (`/orders`)
11. Order Details (`/orders/:id`)
12. Procurement (`/procurement`)
13. Purchase Orders (`/procurement/purchase-orders`)
14. Finance (`/finance`)
15. Invoices (`/finance/invoices`)
16. Payments (`/finance/payments`)
17. Shipments (`/shipments`)
18. AI Assistant (`/ai-assistant`)
19. Agent Activity Centre (`/agents/activity`)
20. Approval Centre (`/approvals`)
21. Notifications (`/notifications`)
22. Reports and Analytics (`/reports`)
23. User Management (`/settings/users`)
24. Organization Settings (`/settings/organization`)
25. Profile and Security Settings (`/settings/profile`)

---

## 6. Signature End-to-End Demo Scenario (Acceptance Gate)

1. A retailer submits an unstructured/structured order: *"50 LED bulbs, 20 fans, and 15 switches"*.
2. Order Intelligence Agent extracts SKUs and quantities into a validated order draft.
3. Inventory Intelligence Agent checks live stock and detects insufficient inventory for one or more SKUs.
4. Procurement Agent compares suppliers (price, reliability, lead time, MOQ) and prepares a Purchase Order draft.
5. Pending approval appears in the Approval Centre; Business Owner reviews reasoning and approves the PO.
6. Goods are received in Procurement/Warehouse; `InventoryTransactions` ledger updates stock deterministically.
7. Order becomes eligible for fulfilment, stock is reserved/deducted, and shipment is dispatched/delivered.
8. Invoice is generated; Finance Agent tracks payment status / overdue alerts.
9. Every action, tool call, approval, and state transition appears in `AuditLogs` and `Agent Activity Centre`.
