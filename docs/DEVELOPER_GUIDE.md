# StockPilot — Developer Guide

**Version:** 1.0 (Final Release Baseline)  

---

## 1. Repository Structure

```
stockpilot/
├── .github/workflows/ci.yml   # GitHub Actions CI (Backend, AI Service, Frontend)
├── docker-compose.yml         # Full local/staging Docker orchestration
├── render.yaml                # Render Blueprint (Backend + private AI Service)
├── nginx/                     # Reverse proxy configs (dev + TLS prod)
├── backend/                   # Node.js 22 ESM + Express + Mongoose + BullMQ
│   ├── src/
│   │   ├── config/            # env.js (Joi), logger.js (Pino), database.js, redis.js
│   │   ├── constants/         # roles.js (10 roles + granular RBAC matrix)
│   │   ├── middleware/        # auth, validate, internalAuth (HMAC), sanitize, requestId, errorHandler
│   │   ├── models/            # 24 Mongoose schemas & compound indexes
│   │   ├── services/          # Deterministic business logic & ACID transactions
│   │   ├── controllers/       # Thin HTTP handlers
│   │   ├── routes/            # /api/v1/* and /api/internal/* routers
│   │   ├── workers/           # BullMQ queue manager
│   │   └── scripts/           # seed.js & devInMemory.js
│   └── tests/                 # 8 Vitest + Supertest suites (MongoMemoryReplSet)
├── ai-service/                # Python 3.12 + FastAPI + LangGraph + NumPy
│   ├── app/
│   │   ├── core/              # config.py, logging.py, security.py (HMAC)
│   │   ├── schemas/           # Pydantic v2 contracts
│   │   ├── tools/             # backend_client.py (authenticated HTTP tool caller)
│   │   ├── analytics/         # forecasting.py (linear demand + MAD anomaly detection)
│   │   └── agents/            # graph.py (Supervisor + 6 specialists), security.py, llm_adapter.py
│   └── tests/                 # 3 Pytest files (12 tests)
├── frontend/                  # React 18 + Vite + Custom CSS (pure JS ES6+)
│   ├── src/
│   │   ├── api/               # Axios client + refresh interceptor
│   │   ├── context/           # AuthContext, ToastContext
│   │   ├── components/        # AppShell, ui.jsx
│   │   ├── pages/             # 26 routed views (25 business pages + /status)
│   │   └── styles/            # tokens.css, global.css
│   └── e2e/                   # Playwright Chromium E2E suite
└── docs/                      # Complete engineering documentation suite
```

---

## 2. Development Commands

| Task | Command |
| :--- | :--- |
| Run Backend tests (29 tests) | `cd backend && npm test` |
| Run Backend w/ ephemeral MongoDB + demo seed | `cd backend && npm run dev:memory` |
| Seed external MongoDB (`MONGODB_URI`) | `cd backend && npm run seed` |
| Run AI Service tests (12 tests) | `cd ai-service && .\.venv\Scripts\pytest.exe -v` |
| Run AI Service locally | `cd ai-service && .\.venv\Scripts\uvicorn.exe app.main:app --port 8000` |
| Run Frontend dev server | `cd frontend && npm run dev` |
| Build Frontend production bundle | `cd frontend && npm run build` |
| Run Playwright browser E2E (2 tests) | `cd frontend && npm run test:e2e` |

---

## 3. Code & Security Conventions

1. **No TypeScript:** Pure ES6+ JavaScript enforced by Joi (Node), Mongoose schemas, and Pydantic v2 (Python).
2. **Never Bypass `applyMovement`:** All stock changes must go through `inventoryService.applyMovement(...)` inside a transaction so `InventoryTransactions` stays immutable and atomic.
3. **Never Trust Client Tenant IDs:** Always derive `organizationId` from `req.auth.organizationId` (or HMAC-verified `req.internalContext.organizationId`).
4. **Human-in-the-Loop AI:** Agent tools under `/api/internal/tools/*` only read data or create `DRAFT` + `Approval` proposals; execution requires human authorization via `/api/v1/approvals/:id/approve`.
