# StockPilot — Known Issues & Limitations

**Last Updated:** 2026-12-10 (Stage 2)  

---

## 1. Environment & Infrastructure Observations

| ID | Area | Description | Impact | Planned Resolution |
| :--- | :--- | :--- | :--- | :--- |
| **KI-001** | Local Tooling | `docker`, `mongod`, and `redis-server` are not installed on the current host's PATH. | Backend, AI service, and frontend start and communicate cleanly, while `/api/v1/ready` reports `degraded` (`503`) for MongoDB and Redis until URIs or local services are provided. | Configure MongoDB Atlas + Redis Cloud `.env` URIs or install Docker Desktop before Stage 3 DB verification. |
| **KI-002** | Stage Scope | Stage 2 covers platform foundation only; domain models and ERP routes are scheduled for Stage 3. | Only health, readiness, security middleware, and system diagnostics UI are active in Stage 2. | Implement Stage 3 core business modules upon user approval. |

---

## 2. Design Limitations (Acknowledged Upfront)

- **LIM-001 (Route Optimization):** Shipment module in v1 focuses on shipment lifecycle, driver assignment, and delivery confirmation; geospatial VRP route optimization is out of scope for initial build.
- **LIM-002 (WhatsApp Integration):** Optional and deferred unless an official provider webhook configuration is added later; primary notifications use in-app + SMTP email.
- **LIM-003 (LLM Provider Reliability):** External LLM latency/outages degrade AI Assistant workflows gracefully (`503`) without affecting core ERP operations.
