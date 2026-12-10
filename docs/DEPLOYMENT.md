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
- [ ] **External Cloud Verification:** Live Render/Vercel/Atlas URLs are pending user cloud account provisioning and credentials.

---

## 6. Verification Status (2026-12-10)

- **Verified Locally:** Production `vite build` (`dist/`) served via `vite preview` at `http://127.0.0.1:4173/` (`HTTP 200`), zero `.env` files committed, GitHub Actions CI workflow pushed to `main`.
- **Not Yet Provisioned Externally:** Live cloud hosting (Vercel/Render/Atlas/Redis Cloud) and `docker compose up` (Docker not installed on current host).
