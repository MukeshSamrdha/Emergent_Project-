# StockPilot — Known Issues & Limitations

**Last Updated:** 2026-12-10 (Stage 1)  

---

## 1. Environment & Infrastructure Observations

| ID | Area | Description | Impact | Planned Resolution |
| :--- | :--- | :--- | :--- | :--- |
| **KI-001** | Local Tooling | `docker`, `mongod`, and `redis-server` are not installed on the current host's PATH. | Containerized Docker Compose, MongoDB replica set, and Redis runtime checks in Stage 2/3 will require either MongoDB Atlas + Redis Cloud URIs, local binary installation, or Docker Desktop. | Documented in `DEPLOYMENT.md`; check/configure runtime targets before Stage 2 verification. |
| **KI-002** | Stage Scope | Stage 1 covers architecture and specifications only; application code has not been scaffolded yet. | No executable code or runtime tests exist yet. | Implement Stage 2 foundation upon user approval. |

---

## 2. Design Limitations (Acknowledged Upfront)

- **LIM-001 (Route Optimization):** Shipment module in v1 focuses on shipment lifecycle, driver assignment, and delivery confirmation; geospatial VRP route optimization is out of scope for initial build.
- **LIM-002 (WhatsApp Integration):** Optional and deferred unless an official provider webhook configuration is added later; primary notifications use in-app + SMTP email.
- **LIM-003 (LLM Provider Reliability):** External LLM latency/outages degrade AI Assistant workflows gracefully (`503`) without affecting core ERP operations.
