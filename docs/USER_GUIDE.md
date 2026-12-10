# StockPilot — User Guide

**Version:** 1.0 (Stage 1 Baseline — To be expanded with UI walkthroughs in Stage 5/8)  

---

## 1. Getting Started (Business Owners)

1. **Register Your Business:** Visit `/register`, enter business name, owner details, and strong password. Verify email via the confirmation link.
2. **Complete Onboarding (`/onboarding`):** Configure currency, tax ID, default tax rate, warehouse code, and invite team members (`INVENTORY_MANAGER`, `PROCUREMENT_MANAGER`, `FINANCE_MANAGER`, `SALES_EMPLOYEE`, `WAREHOUSE_EMPLOYEE`).
3. **Seed or Import Catalog:** Add Categories, Suppliers, Products (SKUs, reorder thresholds), and opening inventory balances.

---

## 2. Role-Based Capabilities Summary

| Role | Primary Pages | Key Actions |
| :--- | :--- | :--- |
| **Business Owner / Admin** | Dashboard, Approvals, Settings, Reports, AI Assistant | Full operational visibility, PO & AI approval decisions, user/role management |
| **Inventory Manager** | Inventory, Product Details, Notifications | Manage products, adjust stock with reasons, review low-stock alerts |
| **Procurement Manager** | Procurement, Suppliers, Purchase Orders | Compare suppliers, create/submit POs, confirm supplier ETAs, receive goods |
| **Finance Manager** | Finance, Invoices, Payments, Customers | Issue invoices, record payments, trigger Razorpay links, send reminders |
| **Sales Employee** | Orders, Customers, AI Assistant | Create/validate/approve customer orders, use AI order parser |
| **Warehouse Employee** | Orders, Shipments, Procurement (Receive) | Pack ready orders, dispatch shipments, confirm deliveries, log goods receipt |
| **Supplier** | Purchase Orders (Scoped) | View assigned POs and confirm delivery dates |
| **Retailer / Customer** | Orders, Invoices, Shipments (Scoped) | Submit orders, track deliveries, view/pay invoices |
