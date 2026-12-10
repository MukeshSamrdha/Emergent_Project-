# StockPilot — User Guide

**Version:** 1.0 (Final Release Baseline)  

---

## 1. Account Setup & Onboarding

1. **Register a New Business (`/register`):** Enter your organization name, owner name, work email, currency, and a strong password (10+ characters with uppercase, lowercase, digit, and symbol).
2. **Onboarding (`/onboarding`):** Configure your Tax/GST ID, default tax rate, business address, and warehouse codes (e.g., `MAIN`, `WEST`).
3. **Invite Team Members (`/settings/users`):** Invite employees, suppliers, or retailers and assign any of the 9 tenant roles (`BUSINESS_OWNER`, `BUSINESS_ADMIN`, `INVENTORY_MANAGER`, `PROCUREMENT_MANAGER`, `FINANCE_MANAGER`, `SALES_EMPLOYEE`, `WAREHOUSE_EMPLOYEE`, `SUPPLIER`, `RETAILER`).
4. **Profile & Sessions (`/settings/profile`):** Update your contact details, rotate your password, or revoke active browser/API sessions.

---

## 2. Daily Operations Guide (All 25 Pages)

### Dashboard & Reports (`/dashboard`, `/reports`)
- View live KPIs aggregated from database records: revenue, pending/completed orders, inventory valuation, low-stock count, receivables, overdue invoices, and pending AI approvals.
- Filter by `from`/`to` dates and export sales time-series to CSV from **Reports & Analytics**.

### Inventory & Products (`/inventory`, `/inventory/products/:id`)
- Create Categories and Product SKUs (org-unique) with purchase/selling prices, tax rates, reorder thresholds, and opening stock.
- Available Stock is always computed as `On-Hand − Reserved`.
- Use **Adjust Stock** for audited cycle-count or damage adjustments (every adjustment requires a reason and writes to the immutable ledger).
- Click any product name to inspect its warehouse stock, immutable **Inventory Transaction Ledger**, **Supplier Comparison**, and **14-Day AI Demand Forecast**.

### Customers & Suppliers (`/customers`, `/suppliers`)
- Manage customer credit limits, payment terms, and `CREDIT_HOLD` toggles.
- Manage suppliers, map product-specific unit costs/MOQs/lead times, and run the **Deterministic Supplier Comparison Tool**.

### Orders & Shipments (`/orders`, `/orders/:id`, `/shipments`)
- Create multi-line orders manually or via the **AI Order Parser** modal.
- Advance orders through `SUBMITTED` -> `VALIDATED` (stock check) -> `APPROVED` (atomic stock reservation + credit limit check) -> `PROCESSING` -> `READY_FOR_DISPATCH`.
- Stage or immediately dispatch shipments on `/shipments` or Order Details (deducting reserved stock atomically), then confirm `DELIVERED` or `FAILED_DELIVERY`.

### Procurement & Purchase Orders (`/procurement`, `/procurement/purchase-orders`)
- Review real-time replenishment shortfalls (net of incoming POs) on `/procurement` and draft POs with one click.
- Submit, approve, confirm, and receive goods (full or partial quantities) on `/procurement/purchase-orders`. Goods receipt automatically increments `On-Hand` stock and updates supplier reliability scores.

### Finance, Invoices & Payments (`/finance`, `/finance/invoices`, `/finance/payments`)
- Generate invoices from approved/delivered orders, scan for overdue invoices, send payment reminders, record manual bank/cash/cheque payments, or create Razorpay test-mode checkout orders.

### Agentic AI & Approvals (`/ai-assistant`, `/approvals`, `/agents/activity`)
- Ask natural-language questions or paste customer orders in **AI Assistant**.
- Review AI-proposed Purchase Orders, Order Drafts, and Payment Reminders in **Approval Centre** (inspecting reasoning factors and proposed payloads before clicking **Approve & Execute** or **Reject**).
- Inspect every LangGraph route and controlled tool execution in **Agent Activity Centre**.
