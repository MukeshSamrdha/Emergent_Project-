# StockPilot — Testing Strategy & Execution Report

**Version:** 1.0 (Stage 1 Baseline)  

---

## 1. Testing Pyramid & Tools

| Layer | Target | Tooling |
| :--- | :--- | :--- |
| **Unit Tests** | Deterministic calculations (inventory, tax/discounts, supplier scoring, state machine, forecasting math) | Vitest (Node.js), Pytest (Python) |
| **Integration / API Tests** | Express routes, RBAC, multi-tenant isolation, MongoDB transactions, concurrent stock reservation, Razorpay webhook verification | Vitest + Supertest + MongoDB test DB / memory replica set |
| **AI Service Tests** | Pydantic schemas, tool allowlisting, prompt-injection resilience, LLM failure fallback, LangGraph routing (mocked LLM + live contract tests) | Pytest + FastAPI TestClient |
| **End-to-End (E2E)** | Registration, onboarding, order creation, PO approval, goods receipt, invoicing, AI assistant, Approval Centre | Playwright |

---

## 2. Mandatory Test Coverage Matrix (Planned)

1. **Authentication:** Valid login, invalid login, expired access token, refresh rotation & reuse detection, password reset, unauthorized requests.
2. **Multi-Tenancy:** Cross-tenant product read/write, cross-tenant order access, cross-tenant invoice/PO access, cross-tenant AI tool calls.
3. **Inventory:** Stock reservation, concurrent reservations preventing negative stock, release on cancel, deduction on shipment, goods receipt ledger integrity.
4. **Orders:** Valid state transitions, invalid transition rejection (`422`), `Idempotency-Key` deduplication, partial fulfilment.
5. **Finance:** Invoice totals/tax accuracy, Razorpay HMAC signature verification, invalid/duplicate webhook rejection, outstanding balance updates.
6. **Agentic AI:** Valid tool execution, invalid Pydantic arguments, unauthorized role tool call denial, prompt-injection attempt handling, timeout/LLM outage fallback, Approval Centre enforcement.
7. **Frontend E2E:** Complete 13-step demonstration scenario through browser UI.

---

## 3. Execution Log

| Stage | Date | Suite | Executed | Passed | Failed | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Stage 1 | 2026-12-10 | Documentation / Design Review | N/A (Pre-code stage) | - | - | Stage 1 contains specifications only; runtime tests begin in Stage 2. |
