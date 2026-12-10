# StockPilot — Changelog

All notable changes to StockPilot are documented in this file.

---

## [0.1.0] - 2026-12-10 — Stage 1: Requirements & Product Design
### Added
- Initialized `stockpilot` repository and `/docs` documentation suite.
- Defined complete product requirements (`PRD.md`) and software specifications (`SRS.md`).
- Designed multi-service architecture (`SYSTEM_ARCHITECTURE.md`), 25-collection MongoDB schema (`DATABASE_DESIGN.md`), REST & internal API contracts (`API_DOCUMENTATION.md`), LangGraph multi-agent architecture (`AGENT_ARCHITECTURE.md`), and deterministic business rules (`BUSINESS_LOGIC.md`).
- Documented security architecture (`SECURITY.md`), STRIDE/LLM threat model (`THREAT_MODEL.md`), ADRs (`DECISIONS.md`), testing strategy (`TESTING.md`), environment templates (`ENVIRONMENT_VARIABLES.md`), and stage tracking (`PROGRESS.md`).

---

## [0.2.0] - 2026-12-10 — Stage 2: Project Foundation
### Added
- Root configuration: `.gitignore`, `docker-compose.yml` (MongoDB `rs0`, Redis, `ai-service`, `backend`, `frontend`, `nginx`), and `nginx/nginx.conf` (blocking external `/api/internal/`).
- `backend/`: Express.js ESM foundation with Joi env validation, Pino logging with secret redaction, `X-Request-Id` correlation, Helmet, CORS allowlist, rate limiter, NoSQL operator key sanitizer, rawBody capture, HMAC-SHA256 internal auth middleware, graceful MongoDB & Redis managers, `/api/v1/health`, `/api/v1/ready`, and 8 Vitest/Supertest tests.
- `ai-service/`: Python 3.12 FastAPI foundation with Pydantic v2 settings, structlog JSON logging, HMAC header builder matching Node.js, `/health`, `/ready`, `pyproject.toml`, and 4 Pytest tests.
- `frontend/`: React 18 + Vite (pure JavaScript ESM) with custom CSS design system (`tokens.css`, `global.css`), Axios API client, `LandingPage`, and live `SystemStatusPage`.
