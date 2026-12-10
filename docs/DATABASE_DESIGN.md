# StockPilot — Database Design Document

**Version:** 1.0 (Stage 1 Baseline)  
**Engine:** MongoDB 7+ with Mongoose 8 ODM (Replica Set / Atlas for ACID multi-document transactions)  

---

## 1. Multi-Tenancy & Indexing Principles

1. **Mandatory `organizationId`:** Every tenant-owned collection carries `organizationId: ObjectId (ref: 'Organization', required: true, index: true)`.
2. **Compound Unique Indexes:** Natural business keys (SKU, category slug, invoice number, order number, PO number) are scoped uniquely per `organizationId`.
3. **Immutable Ledgers & Audit Trails:** `InventoryTransactions`, `Payments`, `AgentToolCalls`, and `AuditLogs` are append-only; corrections are recorded as offsetting entries rather than updates/deletes.
4. **Transactions:** Multi-document ACID sessions (`mongoose.startSession()`) wrap order reservation, cancellation release, PO goods receipt, invoice payment application, and approval execution.

---

## 2. Entity-Relationship Overview

```
Organizations 1──* Users (*──1 Roles)
Organizations 1──* Categories 1──* Products 1──* Inventory ──* InventoryTransactions
Organizations 1──* Suppliers 1──* SupplierProducts *──1 Products
Organizations 1──* Customers 1──* Orders 1──* OrderItems *──1 Products
Orders        1──* Invoices  1──* Payments
Orders        1──* Shipments
Organizations 1──* PurchaseOrders 1──* PurchaseOrderItems *──1 Products
Organizations 1──* Conversations 1──* AgentExecutions 1──* AgentToolCalls
AgentExecutions ──* Approvals ──> AuditLogs
Organizations 1──* Notifications
```

---

## 3. Collection Specifications (24 Collections)

### 3.1 Identity & Tenant Core

1. **`organizations`**
   - Fields: `_id`, `name`, `slug` (unique), `businessType`, `taxId`, `currency` (default `'INR'`), `timezone`, `address` (`line1, city, state, postalCode, country`), `settings` (`defaultTaxRate`, `invoicePrefix`, `poApprovalThreshold`, `lowStockCooldownHours`, `warehouses[]`), `onboardingCompleted` (Boolean), `status` (`ACTIVE | SUSPENDED`), `createdAt`, `updatedAt`.
   - Indexes: `{ slug: 1 } (unique)`, `{ status: 1 }`.

2. **`roles`**
   - Seeded system roles + optional org permissions metadata.
   - Fields: `_id`, `name` (unique enum of 10 roles), `description`, `permissions` (`[String]`, e.g., `inventory:read`, `inventory:write`, `po:approve`), `isSystem` (Boolean).
   - Indexes: `{ name: 1 } (unique)`.

3. **`users`**
   - Fields: `_id`, `organizationId` (nullable only for `SUPER_ADMIN`), `roleName` (String enum), `roleId` (ref `Role`), `firstName`, `lastName`, `email` (unique lowercase), `passwordHash` (Argon2id, `select: false`), `phone`, `emailVerified` (Boolean), `emailVerifyTokenHash`, `emailVerifyExpiresAt`, `passwordResetTokenHash`, `passwordResetExpiresAt`, `failedLoginAttempts`, `lockUntil`, `status` (`ACTIVE | INVITED | DEACTIVATED`), `linkedSupplierId`, `linkedCustomerId`, `lastLoginAt`, `createdAt`, `updatedAt`.
   - Indexes: `{ email: 1 } (unique)`, `{ organizationId: 1, roleName: 1 }`, `{ organizationId: 1, status: 1 }`.

4. **`sessions`** (Refresh token rotation & revocation)
   - Fields: `_id`, `userId`, `organizationId`, `tokenFamilyId`, `refreshTokenHash` (unique), `userAgent`, `ipAddress`, `isRevoked` (Boolean), `revokedAt`, `expiresAt` (TTL index).
   - Indexes: `{ refreshTokenHash: 1 } (unique)`, `{ userId: 1, isRevoked: 1 }`, `{ expiresAt: 1 } (expireAfterSeconds: 0)`.

5. **`counters`** (Atomic sequential numbering per org & entity type)
   - Fields: `_id`, `organizationId`, `entity` (`ORDER | PO | INVOICE | SHIPMENT`), `year`, `seq` (Number).
   - Indexes: `{ organizationId: 1, entity: 1, year: 1 } (unique)`.

---

### 3.2 Catalog & Inventory (Module C)

6. **`categories`**
   - Fields: `_id`, `organizationId`, `name`, `slug`, `description`, `parentCategoryId`, `isActive`, `createdAt`, `updatedAt`.
   - Indexes: `{ organizationId: 1, slug: 1 } (unique)`.

7. **`products`**
   - Fields: `_id`, `organizationId`, `categoryId` (ref `Category`), `name`, `sku`, `barcode`, `description`, `unit` (`pcs`, `box`, `kg`, `m`), `purchasePrice`, `sellingPrice`, `taxRate` (Number, %), `reorderThreshold` (Number), `safetyStock` (Number), `preferredSupplierId` (ref `Supplier`), `isActive` (Boolean), `createdBy`, `createdAt`, `updatedAt`.
   - Indexes: `{ organizationId: 1, sku: 1 } (unique)`, `{ organizationId: 1, barcode: 1 } (sparse)`, `{ organizationId: 1, name: 'text', sku: 'text' }`.

8. **`inventory`**
   - Fields: `_id`, `organizationId`, `productId` (ref `Product`), `warehouseCode` (default `'MAIN'`), `binLocation`, `onHandQty` (`min: 0`), `reservedQty` (`min: 0`), `lastCountedAt`, `lastAlertedAt`, `updatedAt`.
   - Virtual/Computed: `availableQty = onHandQty - reservedQty`.
   - Indexes: `{ organizationId: 1, productId: 1, warehouseCode: 1 } (unique)`, `{ organizationId: 1, onHandQty: 1 }`.

9. **`inventorytransactions`** (Immutable ledger)
   - Fields: `_id`, `organizationId`, `productId`, `inventoryId`, `warehouseCode`, `type` (`ADJUSTMENT_IN | ADJUSTMENT_OUT | RESERVATION | RELEASE | DEDUCTION | RETURN_RESTOCK | GOODS_RECEIPT`), `quantityDelta` (signed), `reservedDelta` (signed), `onHandBefore`, `onHandAfter`, `reservedBefore`, `reservedAfter`, `referenceType` (`ORDER | PURCHASE_ORDER | MANUAL | RETURN`), `referenceId`, `reason`, `performedBy`, `createdAt`.
   - Indexes: `{ organizationId: 1, productId: 1, createdAt: -1 }`, `{ organizationId: 1, referenceType: 1, referenceId: 1 }`.

---

### 3.3 Customers & Suppliers (Module D)

10. **`customers`**
    - Fields: `_id`, `organizationId`, `name`, `companyName`, `email`, `phone`, `taxId`, `billingAddress`, `shippingAddress`, `creditLimit` (Number, default 0), `outstandingBalance` (Number, default 0), `paymentTermsDays` (Number, default 30), `rating` (1–5), `status` (`ACTIVE | INACTIVE | CREDIT_HOLD`), `createdAt`, `updatedAt`.
    - Indexes: `{ organizationId: 1, email: 1 }`, `{ organizationId: 1, companyName: 1 }`.

11. **`suppliers`**
    - Fields: `_id`, `organizationId`, `name`, `companyName`, `email`, `phone`, `taxId`, `address`, `paymentTermsDays`, `reliabilityScore` (0–100, default 85), `totalOrdersCount`, `onTimeOrdersCount`, `averageLeadTimeDays`, `status` (`ACTIVE | INACTIVE`), `createdAt`, `updatedAt`.
    - Indexes: `{ organizationId: 1, companyName: 1 }`, `{ organizationId: 1, reliabilityScore: -1 }`.

12. **`supplierproducts`**
    - Fields: `_id`, `organizationId`, `supplierId` (ref `Supplier`), `productId` (ref `Product`), `supplierSku`, `unitCost`, `moq` (Minimum Order Quantity, `min: 1`), `leadTimeDays` (`min: 1`), `isPreferred` (Boolean), `isActive` (Boolean), `updatedAt`.
    - Indexes: `{ organizationId: 1, supplierId: 1, productId: 1 } (unique)`, `{ organizationId: 1, productId: 1, isActive: 1, unitCost: 1 }`.

---

### 3.4 Orders & Procurement (Modules E & F)

13. **`orders`**
    - Fields: `_id`, `organizationId`, `orderNumber` (e.g. `ORD-2026-00001`), `customerId` (ref `Customer`), `status` (`DRAFT | SUBMITTED | VALIDATED | APPROVED | PROCESSING | READY_FOR_DISPATCH | SHIPPED | PARTIALLY_DELIVERED | DELIVERED | CANCELLED | RETURNED`), `source` (`WEB | AI_PARSED | RETAILER_PORTAL`), `rawPromptText`, `subtotal`, `discountAmount`, `taxAmount`, `shippingFee`, `totalAmount`, `shippingAddress`, `notes`, `idempotencyKey`, `statusHistory[]` (`{ status, changedBy, reason, changedAt }`), `createdBy`, `approvedBy`, `approvedAt`, `createdAt`, `updatedAt`.
    - Indexes: `{ organizationId: 1, orderNumber: 1 } (unique)`, `{ organizationId: 1, idempotencyKey: 1 } (unique, sparse)`, `{ organizationId: 1, customerId: 1, createdAt: -1 }`, `{ organizationId: 1, status: 1 }`.

14. **`orderitems`**
    - Fields: `_id`, `organizationId`, `orderId` (ref `Order`), `productId` (ref `Product`), `sku`, `productName`, `orderedQty`, `reservedQty`, `fulfilledQty`, `unitPrice`, `discountType` (`NONE | PERCENT | FIXED`), `discountValue`, `taxRate`, `taxAmount`, `lineTotal`.
    - Indexes: `{ organizationId: 1, orderId: 1 }`, `{ organizationId: 1, productId: 1 }`.

15. **`purchaseorders`**
    - Fields: `_id`, `organizationId`, `poNumber` (e.g. `PO-2026-00001`), `supplierId` (ref `Supplier`), `status` (`DRAFT | PENDING_APPROVAL | APPROVED | ORDERED | CONFIRMED | PARTIALLY_RECEIVED | RECEIVED | REJECTED | CANCELLED`), `subtotal`, `taxAmount`, `totalAmount`, `expectedDeliveryDate`, `actualDeliveryDate`, `notes`, `recommendationReason`, `generatedByAgentExecutionId`, `approvalId`, `createdBy`, `approvedBy`, `approvedAt`, `createdAt`, `updatedAt`.
    - Indexes: `{ organizationId: 1, poNumber: 1 } (unique)`, `{ organizationId: 1, supplierId: 1, status: 1 }`, `{ organizationId: 1, createdAt: -1 }`.

16. **`purchaseorderitems`**
    - Fields: `_id`, `organizationId`, `purchaseOrderId` (ref `PurchaseOrder`), `productId` (ref `Product`), `sku`, `productName`, `orderedQty`, `receivedQty` (default 0), `unitCost`, `taxRate`, `taxAmount`, `lineTotal`.
    - Indexes: `{ organizationId: 1, purchaseOrderId: 1 }`.

---

### 3.5 Finance & Fulfilment (Modules G & H)

17. **`invoices`**
    - Fields: `_id`, `organizationId`, `invoiceNumber` (e.g. `INV-2026-00001`), `orderId` (ref `Order`), `customerId` (ref `Customer`), `issueDate`, `dueDate`, `subtotal`, `discountAmount`, `taxAmount`, `totalAmount`, `amountPaid` (default 0), `balanceDue`, `status` (`DRAFT | ISSUED | PARTIALLY_PAID | PAID | OVERDUE | VOID`), `lastReminderSentAt`, `reminderCount`, `createdBy`, `createdAt`, `updatedAt`.
    - Indexes: `{ organizationId: 1, invoiceNumber: 1 } (unique)`, `{ organizationId: 1, status: 1, dueDate: 1 }`, `{ organizationId: 1, customerId: 1 }`.

18. **`payments`**
    - Fields: `_id`, `organizationId`, `invoiceId` (ref `Invoice`), `customerId` (ref `Customer`), `amount`, `currency`, `method` (`RAZORPAY | BANK_TRANSFER | CASH | CHEQUE`), `status` (`PENDING | CAPTURED | FAILED | REFUNDED`), `providerOrderId`, `providerPaymentId`, `providerSignatureVerified` (Boolean), `idempotencyKey`, `referenceNumber`, `paidAt`, `recordedBy`, `createdAt`.
    - Indexes: `{ organizationId: 1, idempotencyKey: 1 } (unique, sparse)`, `{ providerPaymentId: 1 } (unique, sparse)`, `{ organizationId: 1, invoiceId: 1 }`.

19. **`shipments`**
    - Fields: `_id`, `organizationId`, `shipmentNumber`, `orderId` (ref `Order`), `customerId`, `warehouseCode`, `carrierName`, `driverName`, `driverPhone`, `vehicleNumber`, `trackingNumber`, `status` (`PENDING_DISPATCH | DISPATCHED | IN_TRANSIT | DELIVERED | FAILED_DELIVERY | RETURNED`), `items[]` (`{ orderItemId, productId, quantity }`), `dispatchedAt`, `estimatedDeliveryAt`, `deliveredAt`, `failureReason`, `createdBy`, `createdAt`, `updatedAt`.
    - Indexes: `{ organizationId: 1, shipmentNumber: 1 } (unique)`, `{ organizationId: 1, orderId: 1 }`, `{ organizationId: 1, status: 1 }`.

---

### 3.6 Notifications, Approvals, AI Observability & Audit

20. **`notifications`**
    - Fields: `_id`, `organizationId`, `recipientUserId`, `type` (`LOW_STOCK | NEW_ORDER | PO_APPROVAL | PO_STATUS | OVERDUE_INVOICE | PAYMENT_RECEIVED | SHIPMENT_UPDATE | AI_RECOMMENDATION`), `title`, `message`, `severity` (`INFO | WARNING | CRITICAL`), `entityType`, `entityId`, `isRead` (Boolean), `readAt`, `emailSent` (Boolean), `createdAt`.
    - Indexes: `{ organizationId: 1, recipientUserId: 1, isRead: 1, createdAt: -1 }`.

21. **`approvals`**
    - Fields: `_id`, `organizationId`, `actionType` (`CREATE_PURCHASE_ORDER | CONFIRM_ORDER_DRAFT | SEND_PAYMENT_REMINDER | STOCK_ADJUSTMENT`), `status` (`PENDING | APPROVED | REJECTED | EXPIRED | EXECUTED | EXECUTION_FAILED`), `title`, `summary`, `reasoningFactors[]`, `proposedPayload` (Mixed), `payloadHash`, `targetEntityType`, `targetEntityId`, `agentExecutionId`, `requestedByUserId`, `requestedByAgent`, `reviewedByUserId`, `reviewNotes`, `reviewedAt`, `executedAt`, `expiresAt`, `createdAt`, `updatedAt`.
    - Indexes: `{ organizationId: 1, status: 1, createdAt: -1 }`, `{ agentExecutionId: 1 }`.

22. **`conversations`**
    - Fields: `_id`, `organizationId`, `userId`, `title`, `messages[]` (`{ role: 'user'|'assistant', content, executionId, structuredData, createdAt }`), `lastMessageAt`, `createdAt`, `updatedAt`.
    - Indexes: `{ organizationId: 1, userId: 1, lastMessageAt: -1 }`.

23. **`agentexecutions`**
    - Fields: `_id`, `organizationId`, `userId`, `conversationId`, `requestId`, `supervisorRoute`, `agentName`, `taskDescription`, `status` (`PENDING | RUNNING | WAITING_FOR_APPROVAL | COMPLETED | FAILED | CANCELLED`), `startedAt`, `completedAt`, `retryCount`, `tokenUsage` (`{ promptTokens, completionTokens, totalTokens }`), `approvalIds[]`, `finalOutput` (Mixed), `errorMessage`, `createdAt`, `updatedAt`.
    - Indexes: `{ organizationId: 1, createdAt: -1 }`, `{ organizationId: 1, status: 1 }`.

24. **`agenttoolcalls`**
    - Fields: `_id`, `organizationId`, `executionId` (ref `AgentExecution`), `agentName`, `toolName`, `arguments` (redacted Mixed), `resultSummary` (Mixed), `status` (`SUCCESS | DENIED | ERROR`), `durationMs`, `errorMessage`, `createdAt`.
    - Indexes: `{ organizationId: 1, executionId: 1, createdAt: 1 }`.

25. **`auditlogs`**
    - Fields: `_id`, `organizationId`, `actorUserId`, `actorRole`, `actorType` (`USER | AGENT_APPROVED | SYSTEM`), `action` (e.g., `PO_APPROVED`, `STOCK_ADJUSTED`, `ROLE_CHANGED`), `entityType`, `entityId`, `beforeState` (Mixed), `afterState` (Mixed), `metadata` (`{ requestId, ipAddress, agentExecutionId, approvalId }`), `createdAt`.
    - Indexes: `{ organizationId: 1, createdAt: -1 }`, `{ organizationId: 1, entityType: 1, entityId: 1 }`.
