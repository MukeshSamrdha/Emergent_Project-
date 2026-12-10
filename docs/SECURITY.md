# StockPilot — Security Design Document

**Version:** 1.0 (Stage 1 Baseline)  

---

## 1. Security Architecture Summary

StockPilot implements defense-in-depth across Identity, Tenant Isolation, API Surface, Database, Payment Processing, and Agentic AI Execution.

---

## 2. Authentication & Session Security

- **Password Hashing:** `argon2id` (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`). Plaintext passwords are never stored or logged.
- **Password Policy:** Minimum 10 characters, requiring uppercase, lowercase, digit, and special character; checked against common breached-password patterns.
- **Token Architecture:**
  - **Access Token:** Short-lived JWT (15m, HS256/RS256 via env secret) containing `{ sub, orgId, role, sessionId }`.
  - **Refresh Token:** Cryptographically random 64-byte token stored in an `HttpOnly`, `SameSite=Lax` (or `Strict` where same-origin), `Secure` (prod) cookie; SHA-256 hash stored in `sessions` collection.
  - **Rotation & Reuse Detection:** Every `/auth/refresh` rotates the refresh token within the same `tokenFamilyId`. Presenting an already-used token immediately revokes the entire `tokenFamilyId`.
- **Brute-Force Protection:** Per-IP + per-email rate limiting on `/auth/login` and `/auth/forgot-password`, plus account lockout escalation (5 failed attempts -> 15 min temporary lock).

---

## 3. Authorization & Multi-Tenant Isolation

- **RBAC Matrix (10 Roles):** Enforced by `requirePermission(permission)` middleware and service-level checks.
  - Example: `RETAILER` can only view/create orders for their `linkedCustomerId` and view their own invoices; `SUPPLIER` can only view/confirm POs for their `linkedSupplierId`; `PROCUREMENT_MANAGER` can draft/receive POs, while high-value PO approvals require `BUSINESS_OWNER` or `BUSINESS_ADMIN`.
- **Tenant Isolation Rule:**
  - `organizationId` is extracted solely from the verified JWT/session (`req.auth.organizationId`).
  - Every Mongoose query includes `{ organizationId: req.auth.organizationId, ... }`.
  - Internal AI tool endpoints require signed tenant context and verify the user's `role` still holds permission to execute the tool.

---

## 4. API & Transport Security

- **Security Headers:** `helmet()` configured with strict Content-Security-Policy, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`.
- **CORS:** Explicit allowlist from `CORS_ALLOWED_ORIGINS` with `credentials: true` (never wildcard `*` with credentials).
- **Input Validation:** Strict schema validation (Joi/Zod) rejecting unknown keys (`stripUnknown` / `abortEarly: false`), capped request body sizes (`1mb` default; raw buffer only on Razorpay webhook route).
- **NoSQL Injection Prevention:** Reject/sanitize keys starting with `$` or containing `.` (`express-mongo-sanitize` or custom deep-key validator) + Mongoose strict schemas + explicit `ObjectId.isValid()` checks.
- **XSS Prevention:** React auto-escaping, no `dangerouslySetInnerHTML`, output sanitization on markdown/AI responses.
- **CSRF Mitigation:** Access tokens passed in `Authorization: Bearer` header (immune to CSRF), refresh cookie scoped with `SameSite=Lax` + `Origin`/`Referer` check on `/auth/refresh` and `/auth/logout`.
- **SSRF Mitigation:** No user-supplied arbitrary URL fetching; LLM/Razorpay/SMTP endpoints come strictly from server env configuration.

---

## 5. AI & Agentic Security Controls

- **Zero Direct DB/Shell Access:** `ai-service` has no DB credentials and no `exec`/`subprocess`/filesystem write tools.
- **Authenticated Internal Channel:** HMAC-SHA256 signature + timestamp anti-replay (`<= 60s`) between `backend` and `ai-service`.
- **Tool Allowlisting:** Each of the 7 agents has a strict static allowlist of tools; Supervisor cannot grant unauthorized tools.
- **Human-in-the-Loop Gate:** No irreversible financial commitment, PO issuance, or customer communication executes without an explicit `Approvals` approval by an authorized human role.
- **Output Redaction:** Logs and final outputs strip sensitive tokens, hashes, internal stack traces, and prompt templates.
- **Resource Caps:** Max graph steps (`10`), max tool calls per execution (`15`), max token budget, execution timeout (`45s`).

---

## 6. Payment Security (Razorpay)

- Payment orders created strictly server-side using authoritative `invoice.balanceDue`.
- Payment confirmation verified server-side via HMAC-SHA256 (`order_id + "|" + payment_id` signed with `RAZORPAY_KEY_SECRET`).
- Webhook endpoint verifies `X-Razorpay-Signature` against raw request body using `crypto.timingSafeEqual` and deduplicates events via unique `providerPaymentId` / `idempotencyKey`.
- Zero card/PAN/CVV storage.

---

## 7. Security Limitations & Honest Posture

Security controls reduce risk but do not guarantee invulnerability. Current design assumptions/limitations (to be tracked in `THREAT_MODEL.md` & `KNOWN_ISSUES.md`):
- Local dev uses HTTP without TLS; HTTPS termination via Nginx/cloud load balancer is mandatory in production.
- Single-region Redis/MongoDB defaults require managed backups and network-level VPC/IP allowlisting in production.
- Multi-agent prompt injection remains an evolving risk area; defense relies on strict tool permissions + human approval gates rather than prompt wording alone.

---

## 8. Security Testing Verification Summary (Stage 6)

| Control | Verification Test | Status |
| :--- | :--- | :--- |
| Password Hashing | Argon2id `$argon2id$` prefix & verification (`moduleA.auth.test.js`) | Verified (Pass) |
| Refresh Token Reuse Detection | Family revocation upon replayed cookie (`moduleA.auth.test.js`) | Verified (Pass) |
| Expired JWT Rejection | `401 TOKEN_EXPIRED` (`stage6.securityHardening.test.js`) | Verified (Pass) |
| Brute-Force Lockout | `423 ACCOUNT_LOCKED` after 5 failed attempts (`moduleA.auth.test.js`) | Verified (Pass) |
| Multi-Tenant Isolation | Cross-tenant Users, Products, Orders, Invoices, POs, and AI Tools return `404` / empty (`moduleA`, `moduleCD`, `stage4`, `stage6`) | Verified (Pass) |
| NoSQL Operator Injection | `$` and `.` keys blocked in query & JSON body (`foundation`, `stage6`) | Verified (Pass) |
| Internal Service HMAC Auth | Missing/stale/tampered signatures rejected; valid HMAC accepted (`foundation`) | Verified (Pass) |
| AI Tool RBAC Enforcement | `WAREHOUSE_EMPLOYEE` denied finance tool (`403` + `DENIED` log) (`stage4`) | Verified (Pass) |
| Prompt Injection Guard | Injection phrases detected, wrapped, and neutralized (`test_agents_and_analytics.py`) | Verified (Pass) |
| Razorpay Webhook Verification | Tampered signature rejected (`401`); duplicate webhook deduplicated (`moduleGHB`, `stage6`) | Verified (Pass) |
| Secret Hygiene | Zero `.env` files tracked in Git (`git ls-files` audit) | Verified (Pass) |
