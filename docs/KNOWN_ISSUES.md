# StockPilot — Known Issues & Limitations

**Last Updated:** 2026-12-10 (Stage 3)  

---

## 1. Environment & Infrastructure Observations

| ID | Area | Description | Impact | Planned Resolution |
| :--- | :--- | :--- | :--- | :--- |
| **KI-001** | Local Tooling | `docker`, `mongod`, and `redis-server` are not installed on the current host's PATH. | Integration tests run against `mongodb-memory-server` (`MongoMemoryReplSet`); cloud production uses MongoDB Atlas + Vercel container runtime. | Install Docker Desktop if full local containerized orchestration is needed. |
| **KI-002** | Cloud Redis (`ready`) | Live Vercel multi-service deployment (`https://stockpilot-nine-tawny.vercel.app`) currently runs with `REDIS_URL=""`, while Railway Redis runs privately inside the unlinked Railway project. | `/api/v1/health` returns `200 up`, and all core ERP + AI workflows run normally with graceful Redis fallback, but `/api/v1/ready` returns `503 degraded` (`mongodb: up`, `aiService: up`, `redis: down`) and BullMQ async job queues are skipped. | Connect a TLS-enabled managed Redis (`rediss://...`, e.g., Upstash) in Vercel env vars or link GitHub to Railway (`StockPilot` project) to activate private Railway Redis. |

---

## 2. Design Limitations (Acknowledged Upfront)

- **LIM-001 (Route Optimization):** Shipment module in v1 focuses on shipment lifecycle, driver assignment, and delivery confirmation; geospatial VRP route optimization is out of scope for initial build.
- **LIM-002 (WhatsApp Integration):** Optional and deferred unless an official provider webhook configuration is added later; primary notifications use in-app + SMTP email.
- **LIM-003 (LLM Provider Reliability):** External LLM latency/outages degrade AI Assistant workflows gracefully (`503`) without affecting core ERP operations.
