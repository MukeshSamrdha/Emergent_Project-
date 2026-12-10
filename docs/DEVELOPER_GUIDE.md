# StockPilot — Developer Guide

**Version:** 1.0 (Stage 1 Baseline)  

---

## 1. Planned Repository Layout

```
stockpilot/
├── backend/                 # Node.js 22 + Express (ESM JavaScript)
│   ├── src/
│   │   ├── config/          # Env validation, DB, Redis, logger
│   │   ├── middleware/      # Auth, RBAC, tenant, validation, rateLimit, errorHandler
│   │   ├── models/          # Mongoose schemas & indexes
│   │   ├── services/        # Deterministic business logic & transactions
│   │   ├── controllers/     # Thin HTTP handlers
│   │   ├── routes/          # Express routers (/api/v1 & /api/internal)
│   │   ├── workers/         # BullMQ queue consumers & scheduled jobs
│   │   └── scripts/         # Seed data & maintenance scripts
│   └── tests/               # Vitest unit & Supertest API integration tests
├── ai-service/              # Python 3.12 + FastAPI + LangGraph
│   ├── app/
│   │   ├── core/            # Config, HMAC internal auth, logging
│   │   ├── schemas/         # Pydantic v2 input/output contracts
│   │   ├── tools/           # Controlled HTTP wrappers to Node internal API
│   │   ├── agents/          # Supervisor + 7 specialized LangGraph nodes
│   │   └── analytics/       # Demand forecasting & anomaly detection
│   └── tests/               # Pytest unit & contract tests
├── frontend/                # React 18 + Vite + Custom CSS (ESM JavaScript)
│   └── src/
│       ├── api/             # Axios client + refresh interceptor
│       ├── context/         # AuthContext, NotificationContext
│       ├── components/      # Reusable UI system (tables, cards, modals, badges)
│       ├── pages/           # 25 application views
│       └── styles/          # Design tokens & layout CSS
└── docs/                    # Mandatory engineering documentation
```

---

## 2. Engineering Conventions

- **No TypeScript** in initial implementation; enforce runtime validation via Joi/Zod (Node), Mongoose schemas (MongoDB), and Pydantic v2 (Python).
- **Thin Controllers:** Controllers only parse validated inputs, invoke service methods with `{ organizationId, userId, role, requestId }`, and format the standard JSON envelope.
- **No Unaudited Inventory Writes:** Always call `inventoryService.applyMovement(...)` inside a session/transaction.
- **Git Workflow:** Commit at the completion of every tested module/stage using clear conventional messages (e.g., `docs(stage-1): complete architecture and specifications`).
