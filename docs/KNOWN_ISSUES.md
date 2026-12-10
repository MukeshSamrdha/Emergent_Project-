# StockPilot — Known Issues & Limitations

**Last Updated:** 2026-12-10 (Stage 3)  

---

## 1. Environment & Infrastructure Observations

| ID | Area | Description | Impact | Planned Resolution |
| :--- | :--- | :--- | :--- | :--- |
| **KI-001** | Local Tooling | `docker`, `mongod`, and `redis-server` are not installed on the current host's PATH. | Stage 3 integration tests verified all MongoDB ACID transactions and workflows against `mongodb-memory-server` (`MongoMemoryReplSet`); live external MongoDB/Redis connections remain unverified until Atlas/Redis Cloud `.env` URIs or Docker Desktop are configured. | Configure MongoDB Atlas + Redis Cloud `.env` URIs or install Docker Desktop for live persistent runtime. |
| **KI-002** | Stage Scope | Stage 5 completed all 25 React frontend views wired to live APIs and passed Vite production build; automated Playwright browser E2E testing across UI flows is scheduled for Stage 6. | Live browser E2E assertions have not been executed yet; Stage 5 verified via Vite build & live dev serving. | Run Playwright E2E + full security suite in Stage 6 upon user approval. |

---

## 2. Design Limitations (Acknowledged Upfront)

- **LIM-001 (Route Optimization):** Shipment module in v1 focuses on shipment lifecycle, driver assignment, and delivery confirmation; geospatial VRP route optimization is out of scope for initial build.
- **LIM-002 (WhatsApp Integration):** Optional and deferred unless an official provider webhook configuration is added later; primary notifications use in-app + SMTP email.
- **LIM-003 (LLM Provider Reliability):** External LLM latency/outages degrade AI Assistant workflows gracefully (`503`) without affecting core ERP operations.
