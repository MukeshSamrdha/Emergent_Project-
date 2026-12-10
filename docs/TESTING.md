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
| Stage 2 | 2026-12-10 | Backend Foundation (`vitest run`) | 8 | 8 | 0 | Verified `/health`, Request ID, `/ready` degraded 503, 404 envelope, NoSQL sanitizer, HMAC internal auth |
| Stage 2 | 2026-12-10 | AI Service Foundation (`pytest -v`) | 4 | 4 | 0 | Verified `/health`, Request ID propagation, `/ready` unreachable fallback, HMAC signature generation |
| Stage 2 | 2026-12-10 | Frontend Production Build (`vite build`) | 1 | 1 | 0 | 1,643 modules transformed; `dist/` generated cleanly in 26.49s |
| Stage 2 | 2026-12-10 | Live Local Integration Probe | 5 | 5 | 0 | Verified live HTTP 200 on `:8000/health`, `:8000/ready` (Node HMAC 200), `:5000/api/v1/health`, `:5173/api/v1/health`, and HTTP 503 degraded on `:5000/api/v1/ready` |
| Stage 3 | 2026-12-10 | Full Backend Suite (`npm test` w/ `MongoMemoryReplSet`) | 21 | 21 | 0 | 6 test files: Foundation (8), Auth/RBAC/Tenancy (5), Inventory/CRM (3), Orders/Procurement (2), Finance/Shipments/Dashboard (2), Seed Script (1). Fixed `partialFilterExpression` index bug on `Order` & `Payment`. |
| Stage 4 | 2026-12-10 | AI Service Suite (`pytest -v`) | 11 | 11 | 0 | Verified prompt-injection guard, order parsing, linear demand forecast, MAD anomaly detection, HMAC enforcement, LangGraph multi-hop PO proposal, LLM failure fallback |
| Stage 4 | 2026-12-10 | Full Backend Suite (`npm test` incl. `stage4.aiAndApprovals.test.js`) | 24 | 24 | 0 | Added RBAC internal tool denial + `AgentToolCall` logging, Approval Centre PO execution + `AuditLog`, and `503` AI outage graceful degradation |
| Stage 4 | 2026-12-10 | Live Node <-> Python Multi-Agent Probe | 4 | 4 | 0 | Verified live `/api/v1/ai/orders/parse` (`ORDER_INTELLIGENCE -> INVENTORY -> PROCUREMENT`), 12 logged tool calls, Approval execution (`PO APPROVED`), and `/api/v1/ai/forecasts/demand` |
| Stage 5 | 2026-12-10 | Frontend Production Build (`vite build`) | 1 | 1 | 0 | All 25 pages & Recharts/Lucide/Router dependencies bundled cleanly (2,086 modules transformed in 29.20s) |
| Stage 6 | 2026-12-10 | Full Backend Suite (`npm test`) | 29 | 29 | 0 | 8 files incl. `stage6.securityHardening.test.js` (expired JWT, body NoSQL injection, cross-tenant Order/Invoice/PO, invalid tool args, spoofed Razorpay webhook) |
| Stage 6 | 2026-12-10 | Full Python AI Suite (`pytest -v`) | 12 | 12 | 0 | Includes `test_security_timeouts.py` (`504 AGENT_TIMEOUT`), prompt injection, forecasting, MAD anomaly detection, LangGraph routing |
| Stage 6 | 2026-12-10 | Playwright Chromium E2E (`npm run test:e2e`) | 2 | 2 | 0 | Verified live browser registration->onboarding->dashboard, login->order creation->AI Assistant PO proposal->Approval Centre execution->Agent Activity->Invoices |
| Stage 6 | 2026-12-10 | Post-Fix Vite Production Build | 1 | 1 | 0 | Verified clean production bundle (`dist/`) after `OrdersPage.jsx` fix |
| Stage 8 | 2026-12-10 | Final Playwright E2E & Vite Build | 3 | 3 | 0 | Verified 2/2 Playwright E2E journeys after `OrdersPage.jsx` loading-state guard + `vite build` (17.09s) |
