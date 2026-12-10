# StockPilot — End-to-End Demonstration Guide

**Version:** 1.0 (Final Release Baseline — Verified Live)  

---

## 1. Pre-Seeded Demo Environment

Start the three services locally (`ai-service` on `:8000`, `backend` via `npm run dev:memory` on `:5000`, `frontend` on `:5173`), then open `http://127.0.0.1:5173/login`.

- **Tenant A:** **Apex Electricals & Supplies Pvt Ltd** (`owner@apex.stockpilot.local` / `DemoUser@2026!`)
- **Tenant B:** **Metro Hardware & Distributors** (`owner@metro.stockpilot.local` / `DemoUser@2026!`)

---

## 2. Signature 13-Step Business Workflow (UI Walkthrough)

1. **Sign In:** On `/login`, click **Apex Electricals Owner**. Confirm live KPIs load on `/dashboard`.
2. **Submit Unstructured Retailer Order:** Open `/ai-assistant` (or `/orders` -> **AI Order Parser**), select customer **Kiran Retail Mart**, and send:
   > *"I need 50 LED bulbs, 20 fans and 15 switches."*
3. **Order Intelligence Agent:** Parses quantities (`50`, `20`, `15`), matches real tenant SKUs (`LED-12W-SMT` / `LED-9W`, `FAN-EXH-200` / `FAN-1200`, `SW-6A`), and creates a `DRAFT` Order (`ORD-2026-...`).
4. **Inventory Intelligence Agent:** Checks live stock and detects insufficient available stock (e.g., 30 available vs 50 requested for LED bulbs).
5. **Procurement Agent:** Automatically invoked by Supervisor; calls `compare_suppliers` (weighing unit cost, reliability score, lead time, and MOQ) and selects **Apex Prime Luminaires**.
6. **Draft PO & Approval Gate:** Generates a `DRAFT` Purchase Order (`PO-2026-...`) and queues pending proposals in **Approval Centre**.
7. **Owner Approval (`/approvals`):** Open **Approval Centre**, inspect reasoning factors and payload, enter optional review notes, and click **Approve & Execute** on the PO proposal.
8. **Goods Receipt (`/procurement/purchase-orders`):** Locate the approved PO, click **Receive Goods**, and confirm receipt quantities.
9. **Immutable Ledger Update (`/inventory`):** Open the product's detail page (`/inventory/products/:id`) to verify the `GOODS_RECEIPT` entry in the **Inventory Transaction Ledger** and updated `Available` quantity.
10. **Order Fulfilment (`/orders/:id`):** Advance the customer order (`SUBMITTED` -> `VALIDATED` -> `APPROVED` [reserves stock] -> **Dispatch Shipment** [deducts stock] -> mark `DELIVERED` on `/shipments`).
11. **Invoice Generation (`/orders/:id` -> `/finance/invoices`):** Click **Generate Invoice** on Order Details, then inspect it in **Invoices**.
12. **Finance Agent & Payment Tracking (`/ai-assistant` & `/finance/invoices`):** Ask AI Assistant *"Which invoices are overdue?"* to see live overdue detection, and record a manual payment or create a Razorpay test order in **Invoices**.
13. **Full Auditability (`/agents/activity` & `/settings/organization`):** Inspect every `AgentExecution`, `AgentToolCall` (duration + status), and `AuditLog` (`AGENT_APPROVED`) record.

---

## 3. Tenant Isolation Verification

Sign out, log in as **Metro Hardware Owner** (`owner@metro.stockpilot.local`), and verify that Metro Hardware has completely isolated orders, customers, suppliers, inventory balances, approvals, and AI conversations.
