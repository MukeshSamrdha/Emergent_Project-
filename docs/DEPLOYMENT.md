# StockPilot — Deployment Guide

**Version:** 1.0 (Stage 1 Baseline)  

---

## 1. Target Architecture & Environments

### Local Development
- **Frontend:** Vite dev server (`http://localhost:5173`)
- **Backend:** Node.js + Express (`http://localhost:5000`)
- **AI Service:** Python Uvicorn + FastAPI (`http://localhost:8000`)
- **Datastores:** MongoDB (Replica Set enabled for transactions — Atlas or local Docker) & Redis 7

### Production Reference Topology
- **Frontend:** Static build (`vite build`) hosted on Vercel or served via Nginx.
- **Core Backend:** Containerized Node.js API + BullMQ Worker on Render / Railway / Cloud Run / VPS behind Nginx.
- **AI Service:** Containerized FastAPI service on private internal network (exposed only to Backend).
- **Database & Cache:** MongoDB Atlas (M10+ or free tier replica set) + Managed Redis (Upstash / Redis Cloud).

---

## 2. Planned Repository & Docker Layout (Stage 2)

```
stockpilot/
├── frontend/          # React 18 SPA (Vite, JavaScript)
├── backend/           # Node.js 22 Express API + BullMQ Workers
├── ai-service/        # Python 3.12 FastAPI + LangGraph Multi-Agent Service
├── nginx/             # Reverse proxy config
├── docker-compose.yml # Full local/staging stack orchestration
└── docs/              # Engineering documentation
```

---

## 3. Environment Prerequisites Observed on Current Host (2026-12-10)

- `Node.js v22.11.0` — Available
- `Python 3.12.6` — Available
- `Git 2.47.0` — Available
- `Docker` / `mongod` / `redis-server` — **Not currently installed on local host PATH.** Stage 2/3 verification will either require Docker Desktop, local MongoDB/Redis binaries, or cloud MongoDB Atlas + Redis connection strings.

---

## 4. Verification Status

- **Stage 1:** Deployment topology documented. No services deployed yet.
