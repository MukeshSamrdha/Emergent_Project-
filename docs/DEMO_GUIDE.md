# StockPilot — End-to-End Demonstration Guide

**Version:** 1.0 (Stage 1 Baseline — Executable after Stage 5/6)  

---

## 1. Demo Tenants (Planned Seed Data)

1. **Tenant A — Apex Electricals & Supplies Pvt Ltd** (Primary demo business)
2. **Tenant B — Metro Hardware & Distributors** (Used to verify strict multi-tenant isolation)
3. **Platform Super Admin** (`superadmin@stockpilot.local`)

---

## 2. Signature 13-Step Business Workflow Scenario

1. **Retailer Order Submission:** Retailer (or Sales Employee) enters natural-language order: *"I need 50 LED bulbs, 20 fans and 15 switches."*
2. **Order Intelligence Agent:** Parses text -> searches Tenant A SKUs -> maps exact products and quantities into a validated order draft.
3. **Inventory Intelligence Agent:** Checks live stock -> detects insufficient available stock for one or more requested items.
4. **Shortfall Detection:** Backend calculates exact replenishment gap including `reorderThreshold` and incoming POs.
5. **Procurement Agent:** Calls `compare_suppliers` -> evaluates unit price, reliability score, lead time, and MOQ -> selects optimal supplier.
6. **Draft PO & Approval Gate:** Creates a `DRAFT` Purchase Order + an `Approvals` entry with full reasoning factors.
7. **Human Approval:** Business Owner opens **Approval Centre**, reviews supplier comparison and cost, and clicks **Approve**.
8. **Goods Receipt:** Procurement/Warehouse receives the ordered goods against the PO.
9. **Ledger Update:** `InventoryTransactions` records `GOODS_RECEIPT`; `availableQty` increases deterministically.
10. **Order Fulfilment Readiness:** Order moves through `APPROVED` (atomic stock reservation) -> `PROCESSING` -> `READY_FOR_DISPATCH` -> `SHIPPED` -> `DELIVERED`.
11. **Invoice Generation:** Finance generates the invoice with accurate tax/discount math and sequential invoice number.
12. **Finance Agent Tracking:** Finance Agent tracks payment status / overdue aging and prepares payment reminder if overdue; Razorpay test payment or bank payment updates `balanceDue`.
13. **Full Auditability:** Every step, tool call, approval decision, and state change is inspectable in **Agent Activity Centre** and **Audit Logs**.
