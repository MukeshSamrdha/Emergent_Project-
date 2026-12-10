# StockPilot — Agentic AI-Powered Business Operations Platform

**Status:** Deployed Live on Vercel (`https://stockpilot-nine-tawny.vercel.app`) + MongoDB Atlas; All 8 Stages Complete (Core ERP + LangGraph Multi-Agent AI + 25-Page React SaaS UI + Security & E2E Verified).

**Live Production URL:** https://stockpilot-nine-tawny.vercel.app

StockPilot is a multi-tenant B2B SaaS ERP and business automation platform built for wholesale distributors, retail suppliers, and inventory-intensive SMEs. It combines a deterministic, transaction-safe core ERP (Node.js + Express + MongoDB + Redis/BullMQ) with a supervisor-orchestrated multi-agent AI service (Python + FastAPI + LangChain + LangGraph) gated by human-in-the-loop approvals.

---

## Core Architecture

- **Frontend (`frontend/`):** React 18 (ES6+ JavaScript, Vite), React Router, Axios (in-memory JWT + `HttpOnly` refresh retry), Context API, Recharts, Lucide icons, and a custom CSS design system across **25 live pages**.
- **Core Backend (`backend/`):** Node.js 22 (ESM) + Express.js + Mongoose ODM + Redis/BullMQ workers. Owns 100% of authentication, Argon2id hashing, 10-role RBAC, tenant isolation, ACID inventory ledgers, order/PO state machines, Razorpay HMAC verification, and audit logging.
- **AI Service (`ai-service/`):** Python 3.12 + FastAPI + Pydantic v2 + LangGraph `StateGraph` + NumPy. Orchestrates **Supervisor** + **6 specialized agents** (`Order Intelligence`, `Inventory Intelligence`, `Procurement`, `Finance`, `Business Analytics`, `Fulfilment`) with zero direct database access—every tool call goes through HMAC-signed `/api/internal/tools/*` endpoints with strict RBAC and `AgentToolCall` logging.

---

## Quick Start (Local Development)

### 1. Start Python AI Service
```powershell
cd ai-service
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. Start Core Backend
With external MongoDB & Redis URIs configured in `backend/.env`:
```powershell
cd backend
npm install
npm run seed
npm start
```
Or, without local `mongod` installed, launch with an ephemeral seeded MongoDB Replica Set:
```powershell
cd backend
npm install
npm run dev:memory
```

### 3. Start React Frontend
```powershell
cd frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173`.

---

## Demo Accounts (Seeded Automatically by `seed.js` / `dev:memory`)

Password for all demo accounts: `DemoUser@2026!`

| Workspace / Role | Email | Purpose |
| :--- | :--- | :--- |
| **Apex Electricals (Owner)** | `owner@apex.stockpilot.local` | Primary demo tenant (32 products, orders, overdue invoice, supplier quotes) |
| **Apex Inventory Manager** | `inventory@apex.stockpilot.local` | Inventory & goods receipt RBAC scope |
| **Apex Finance Manager** | `finance@apex.stockpilot.local` | Invoicing, payments & reminders RBAC scope |
| **Metro Hardware (Owner)** | `owner@metro.stockpilot.local` | Independent second tenant for isolation verification |
| **Platform Super Admin** | `superadmin@stockpilot.local` | Cross-tenant platform status management |

---

## Automated Test Suites

| Layer | Command | Latest Verified Result |
| :--- | :--- | :--- |
| **Backend API, Transactions & Security** | `cd backend && npm test` | **29/29 passed** (8 Vitest/Supertest suites w/ `MongoMemoryReplSet`) |
| **Python AI Agents & Forecasting** | `cd ai-service && .\.venv\Scripts\pytest.exe -v` | **12/12 passed** (Pytest) |
| **Frontend Browser E2E** | `cd frontend && npm run test:e2e` | **2/2 passed** (Playwright Chromium against live stack) |
| **Frontend Production Build** | `cd frontend && npm run build` | **Passed** (Vite `dist/` bundle) |

---

## Documentation (`/docs`)

| Document | Description |
| :--- | :--- |
| [PROJECT_OVERVIEW.md](./docs/PROJECT_OVERVIEW.md) | Vision, scope, roles, and phased roadmap |
| [PRD.md](./docs/PRD.md) & [SRS.md](./docs/SRS.md) | Product & software requirements |
| [SYSTEM_ARCHITECTURE.md](./docs/SYSTEM_ARCHITECTURE.md) | Service topology, communication, graceful degradation |
| [DATABASE_DESIGN.md](./docs/DATABASE_DESIGN.md) | 25 MongoDB collections, indexes, ACID transactions |
| [API_DOCUMENTATION.md](./docs/API_DOCUMENTATION.md) | REST, internal tool, and Python AI endpoints |
| [AGENT_ARCHITECTURE.md](./docs/AGENT_ARCHITECTURE.md) | LangGraph supervisor, 7 agents, tool permissions |
| [BUSINESS_LOGIC.md](./docs/BUSINESS_LOGIC.md) | Inventory ledger math, state machines, scoring formulas |
| [SECURITY.md](./docs/SECURITY.md) & [THREAT_MODEL.md](./docs/THREAT_MODEL.md) | Security controls, STRIDE/LLM threats, limitations |
| [TESTING.md](./docs/TESTING.md) | Complete test matrix and execution history |
| [DEPLOYMENT.md](./docs/DEPLOYMENT.md) & [ENVIRONMENT_VARIABLES.md](./docs/ENVIRONMENT_VARIABLES.md) | Docker, Render, Vercel, Nginx, CI/CD, and env vars |
| [USER_GUIDE.md](./docs/USER_GUIDE.md) | Role-by-role SaaS operator manual |
| [DEVELOPER_GUIDE.md](./docs/DEVELOPER_GUIDE.md) | Codebase layout, conventions, local commands |
| [DEMO_GUIDE.md](./docs/DEMO_GUIDE.md) | Step-by-step 13-step end-to-end demonstration walkthrough |
| [DECISIONS.md](./docs/DECISIONS.md), [CHANGELOG.md](./docs/CHANGELOG.md), [KNOWN_ISSUES.md](./docs/KNOWN_ISSUES.md), [PROGRESS.md](./docs/PROGRESS.md) | ADRs, changelog, limitations, and progress checklist |
