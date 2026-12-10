# StockPilot — Deployment Guide

**Version:** 1.0 (Stage 7)  

---

## 1. Deployment Artifacts Included

| File | Purpose |
| :--- | :--- |
| `.github/workflows/ci.yml` | GitHub Actions CI running Backend (29 Vitest), AI Service (12 Pytest), and Frontend (`vite build`) on every push/PR to `main` |
| `docker-compose.yml` | Full local/staging stack (MongoDB 7 `rs0` replica set, Redis 7, Python AI Service, Node.js Backend, React Frontend, Nginx) |
| `backend/Dockerfile` | Hardened non-root Node 22 Alpine container |
| `ai-service/Dockerfile` | Hardened non-root Python 3.12 Slim container |
| `frontend/Dockerfile` | Multi-stage Vite build + Nginx SPA server |
| `nginx/nginx.conf` | Reverse proxy routing `/api/v1/` -> Backend, blocking `/api/internal/` (`403`), serving Frontend |
| `nginx/nginx.prod.conf` | HTTPS/TLS termination template with HSTS & security headers |
| `render.yaml` | Render Blueprint (`stockpilot-backend` public web service + `stockpilot-ai-service` private container service) |
| `frontend/vercel.json` | Vercel SPA fallback rewrites & security headers |

---

## 2. Option A: Local Development (No Docker Required)

1. **AI Service:**
   ```powershell
   cd ai-service
   python -m venv .venv
   .\.venv\Scripts\pip install -r requirements.txt
   .\.venv\Scripts\uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```
2. **Backend (with external MongoDB/Redis in `backend/.env`):**
   ```powershell
   cd backend
   npm install
   npm run seed
   npm start
   ```
   *Or without local `mongod` installed:*
   ```powershell
   npm run dev:memory
   ```
3. **Frontend:**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

---

## 3. Option B: Docker Compose (Full Containerized Stack)

1. Copy `.env.example` -> `.env` in `backend/`, `ai-service/`, and `frontend/` and replace all default secrets.
2. Run:
   ```bash
   docker compose up --build -d
   ```
3. Seed demo businesses inside the backend container:
   ```bash
   docker compose exec backend node src/scripts/seed.js
   ```
4. Access via Nginx at `http://localhost` (or Frontend `http://localhost:5173`, Backend `http://localhost:5000/api/v1/health`).

---

## 4. Option C: Cloud Production Deployment (Vercel + Render + Atlas + Redis)

1. **Database & Cache:**
   - Provision **MongoDB Atlas** cluster (replica set enabled by default for ACID transactions) and create least-privilege DB user.
   - Provision **Managed Redis** (Upstash / Redis Cloud).
2. **Backend & AI Service (Render Blueprint):**
   - Connect GitHub repo `Emergent_Project-` in Render -> select `render.yaml`.
   - Set secret environment variables (`MONGODB_URI`, `REDIS_URL`, `INTERNAL_SERVICE_TOKEN`, `INTERNAL_HMAC_SECRET`, `CORS_ALLOWED_ORIGINS`, `APP_BASE_URL`, `BACKEND_INTERNAL_URL`, `GEMINI_API_KEY`/`OPENAI_API_KEY`, `RAZORPAY_*`).
   - Verify `stockpilot-ai-service` runs as a **private service** (`type: pserv`) unreachable from public internet.
3. **Frontend (Vercel):**
   - Import `frontend/` root directory on Vercel (`vite build`, output `dist`).
   - Set `VITE_API_BASE_URL=https://<your-backend-domain>/api/v1`.
4. **Post-Deploy Verification:**
   - Check `GET https://<backend>/api/v1/health` (`200`) and `/api/v1/ready` (`200` with MongoDB, Redis, and AI Service `up`).
   - Run `node src/scripts/seed.js` once if deploying a demo environment.

---

## 5. Production Security Checklist

- [x] Non-root container users (`appuser`) in `backend/Dockerfile` and `ai-service/Dockerfile`.
- [x] Production startup fails fast if default dev secrets (`JWT_ACCESS_SECRET`, `INTERNAL_SERVICE_TOKEN`, `INTERNAL_HMAC_SECRET`) are still active.
- [x] Zero `.env` files tracked in Git (`git ls-files` audited).
- [x] Nginx blocks external `/api/internal/` requests (`403`).
- [x] **External Cloud Verification:** Deployed and verified live on Vercel Multi-Service (`https://stockpilot-nine-tawny.vercel.app`) backed by MongoDB Atlas (`cluster0.wvcg8rp.mongodb.net/stockpilot`).

---

## 6. Verification Status (2026-12-10)

- **Deployed & Verified Live (Vercel + MongoDB Atlas):**
  - **Live URL:** `https://stockpilot-nine-tawny.vercel.app` (Deployment ID: `dpl_GsyLZYHnNCxKLNqA21PDBZuC4ogJ`, state: `READY`).
  - **Architecture:** Single Vercel project (`stockpilot`) using Vercel Services (`frontend` Vite SPA, `backend` Node.js 22 container, and private `ai` Python 3.12 FastAPI + LangGraph container via private service binding `AI_SERVICE_URL`).
  - **Verified Live Endpoints:** `GET /` (`200`), `GET /api/v1/health` (`200`), `POST /api/v1/auth/login` + `HttpOnly` cookie (`200`), `POST /api/v1/auth/refresh` rotation (`200`), `GET /api/v1/dashboard/summary` (`200` against live MongoDB Atlas), `POST /api/v1/ai/conversations/:id/messages` (`COMPLETED`), and `POST /api/v1/ai/orders/parse` (`WAITING_FOR_APPROVAL` with multi-agent procurement proposal).
  - **Redis Note:** `/api/v1/ready` currently reports `503 degraded` (`mongodb: up`, `aiService: up`, `redis: down`) on Vercel because `REDIS_URL` is blank; core ERP and AI workflows operate normally with graceful Redis fallback. A Railway project (`StockPilot`) with Redis (`redis:8.2`) is also provisioned if always-on Railway container hosting is desired later (requires authorizing the Railway GitHub App on the repository).
