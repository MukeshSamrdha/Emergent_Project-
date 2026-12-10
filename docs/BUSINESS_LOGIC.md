# StockPilot — Business Logic & Rules Specification

**Version:** 1.0 (Stage 1 Baseline)  

---

## 1. Deterministic Inventory Rules (Module C)

### 1.1 Fundamental Invariant
For every `(organizationId, productId, warehouseId)` inventory record:
- `availableQty = onHandQty - reservedQty`
- `onHandQty >= 0`
- `reservedQty >= 0`
- `reservedQty <= onHandQty`

No code path may mutate `onHandQty` or `reservedQty` without writing a corresponding immutable document to `InventoryTransactions` inside the same transaction/atomic flow.

### 1.2 Stock Movement Operations

| Operation | `onHandQty` Delta | `reservedQty` Delta | `availableQty` Effect | Ledger Type |
| :--- | :--- | :--- | :--- | :--- |
| Manual Stock In / Opening Balance | `+qty` | `0` | `+qty` | `ADJUSTMENT_IN` |
| Manual Stock Out (Damage/Loss) | `-qty` (requires `availableQty >= qty`) | `0` | `-qty` | `ADJUSTMENT_OUT` |
| Order Stock Reservation | `0` | `+qty` (requires `availableQty >= qty`) | `-qty` | `RESERVATION` |
| Order Cancellation / Release | `0` | `-qty` (requires `reservedQty >= qty`) | `+qty` | `RELEASE` |
| Order Fulfilment / Shipment | `-qty` | `-qty` (requires `reservedQty >= qty`) | `0` | `DEDUCTION` |
| Eligible Order Return (Restockable) | `+qty` | `0` | `+qty` | `RETURN_RESTOCK` |
| PO Goods Receipt | `+qty` | `0` | `+qty` | `GOODS_RECEIPT` |

### 1.3 Concurrency Protection
Reservation queries enforce an atomic conditional predicate:
`{ organizationId, productId, warehouseId, $expr: { $gte: [{ $subtract: ["$onHandQty", "$reservedQty"] }, qty] } }`
If no document matches, the service aborts with `409 Conflict (INSUFFICIENT_STOCK)` and reports exact `availableQty`.

### 1.4 Reorder Calculation
`shortfall = max(0, (reorderThreshold + safetyStock) - (availableQty + incomingPoQty))`
Where `incomingPoQty` sums `orderedQty - receivedQty` across active POs in `APPROVED`, `ORDERED`, `CONFIRMED`, `PARTIALLY_RECEIVED`.

---

## 2. Order Lifecycle & State Machine (Module E)

### 2.1 Allowed States & Transitions
```
DRAFT ──> SUBMITTED ──> VALIDATED ──> APPROVED ──> PROCESSING ──> READY_FOR_DISPATCH ──> SHIPPED ──> DELIVERED
  │           │             │            │             │                  │                 │           │
  └───────────┴─────────────┴────────────┴─────────────┴──────────────────┘                 │           │
                                      │                                                     v           v
                                      └──────────────────> CANCELLED <────────────── (Return/Fail)  RETURNED
```
Also supports `PARTIALLY_DELIVERED` between `SHIPPED` and `DELIVERED` when partial fulfilment is active.

**Strict Transition Map:**
- `DRAFT` -> `SUBMITTED`, `CANCELLED`
- `SUBMITTED` -> `VALIDATED`, `CANCELLED`
- `VALIDATED` -> `APPROVED`, `CANCELLED`
- `APPROVED` -> `PROCESSING`, `CANCELLED` (releases stock reservation on cancel)
- `PROCESSING` -> `READY_FOR_DISPATCH`, `CANCELLED` (releases stock reservation on cancel)
- `READY_FOR_DISPATCH` -> `SHIPPED`, `CANCELLED` (releases stock reservation on cancel)
- `SHIPPED` -> `PARTIALLY_DELIVERED`, `DELIVERED`
- `PARTIALLY_DELIVERED` -> `DELIVERED`, `RETURNED`
- `DELIVERED` -> `RETURNED`
- `CANCELLED`, `RETURNED` -> terminal states.

Any transition outside this map is rejected with `422 Unprocessable Entity (INVALID_STATE_TRANSITION)`.

### 2.2 Order Pricing & Credit Validation
- Line subtotal: `lineGross = unitPrice * quantity`
- Line discount: `lineDiscount = discountType === 'PERCENT' ? lineGross * (discountValue / 100) : discountValue`
- Taxable base: `taxable = max(0, lineGross - lineDiscount)`
- Line tax: `lineTax = round2(taxable * (taxRatePercent / 100))`
- Order total: `sum(taxable + lineTax) - orderDiscount + shippingFee`
- **Credit Limit Check (on `VALIDATED` -> `APPROVED`):** If payment terms are credit-based, `(customer.outstandingBalance + order.totalAmount) <= customer.creditLimit` unless overridden by `FINANCE_MANAGER` or `BUSINESS_OWNER`.

---

## 3. Procurement & Supplier Scoring (Module F)

### 3.1 PO Lifecycle
`DRAFT` -> `PENDING_APPROVAL` -> `APPROVED` -> `ORDERED` -> `CONFIRMED` -> `PARTIALLY_RECEIVED` -> `RECEIVED` (plus `REJECTED` / `CANCELLED`).

### 3.2 Supplier Comparison Formula
For eligible active `SupplierProducts` where `requestedQty >= moq` (or flagged if below MOQ):
Normalized score (`0` to `100`):
- **Price Competitiveness (45%):** `minUnitCost / supplier.unitCost`
- **Reliability Score (30%):** `supplier.reliabilityScore / 100` (derived from historical on-time & complete deliveries)
- **Lead Time Score (25%):** `minLeadTime / max(1, supplier.leadTimeDays)`

Each recommendation exposes the exact component scores and raw metrics so approvers see why a supplier ranked #1.

---

## 4. Finance, Invoicing & Payments (Module G)

### 4.1 Invoice Generation & Balances
- Generated from an `APPROVED`+ order (single or cumulative per order, preventing over-invoicing beyond `order.totalAmount`).
- `balanceDue = round2(totalAmount - amountPaid)`
- Status rules:
  - `amountPaid === 0` and `now <= dueDate` -> `ISSUED`
  - `amountPaid > 0` and `balanceDue > 0` -> `PARTIALLY_PAID`
  - `balanceDue === 0` -> `PAID`
  - `balanceDue > 0` and `now > dueDate` (and not `DRAFT`/`VOID`) -> `OVERDUE`

### 4.2 Payment Idempotency & Customer Balance
- Every payment capture (manual or Razorpay) requires an `idempotencyKey` (or `providerPaymentId`).
- Recording a verified `CAPTURED` payment atomically increments `invoice.amountPaid`, recalculates `balanceDue` & status, and decrements `customer.outstandingBalance`.
- Customer `outstandingBalance` equals the sum of `balanceDue` across all `ISSUED`, `PARTIALLY_PAID`, and `OVERDUE` invoices for that customer.

---

## 5. Human-in-the-Loop Approval Rules

Actions requiring an `Approvals` gate when initiated by AI agents (or exceeding role thresholds):
1. Submitting/issuing a Purchase Order (`CREATE_PURCHASE_ORDER`).
2. Dispatching batch payment reminders to customers (`SEND_PAYMENT_REMINDER`).
3. Confirming an AI-parsed order draft (`CONFIRM_ORDER_DRAFT`).
4. Large inventory write-off adjustments (`STOCK_ADJUSTMENT`).

An approval record stores a snapshot of the proposed payload, `payloadHash`, target entity, reasoning factors, `requestedByAgent`, and `expiresAt`. Upon approval, the backend validates the current state hasn't drifted incompatibly, executes the deterministic service method, records `approvedBy`, and writes an `AuditLogs` entry.
