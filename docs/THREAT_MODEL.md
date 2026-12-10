# StockPilot — Threat Model

**Version:** 1.0 (Stage 1 Baseline)  
**Methodology:** STRIDE + OWASP API Top 10 + OWASP Top 10 for LLM/Agentic Applications  

---

## 1. Trust Boundaries

1. **TB-1:** Untrusted Public Internet <-> Nginx / Express API.
2. **TB-2:** Authenticated Tenant User <-> Express Tenant/RBAC Enforcement.
3. **TB-3:** Express Core Backend <-> Python AI Service (`ai-service`).
4. **TB-4:** Python AI Service <-> External LLM Provider.
5. **TB-5:** Razorpay Webhook <-> Express Payment Verification Endpoint.

---

## 2. Threat Matrix & Mitigations

| ID | Threat / Attack Vector | Category | Severity | Mitigation Strategy | Verification Plan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **T-01** | Cross-tenant IDOR (User A guesses Org B's order/product ObjectId) | Elevation / Info Disclosure | Critical | Derive `organizationId` exclusively from JWT; include `organizationId` in every DB query & update predicate; return `404` consistently. | Automated Supertest cross-tenant access suite |
| **T-02** | Refresh token theft & replay | Spoofing | High | `HttpOnly` Secure cookie + rotating refresh token + reuse detection revoking entire `tokenFamilyId`. | Auth unit & integration tests |
| **T-03** | Brute-force login / credential stuffing | Spoofing | High | Argon2id hashing + per-IP & per-account rate limiting + temporary lockout after 5 failures. | Rate-limit integration test |
| **T-04** | NoSQL operator injection (`{ "$ne": "" }`) | Tampering | High | Strip `$` and `.` keys on inputs, validate all payloads with Joi/Zod schemas, enforce `ObjectId.isValid`. | Malicious payload Supertest cases |
| **T-05** | Race condition causing negative stock (concurrent order approvals) | Tampering | High | Atomic conditional `findOneAndUpdate` (`onHandQty - reservedQty >= qty`) inside MongoDB ACID transactions. | Concurrent `Promise.all` reservation test |
| **T-06** | Forged payment confirmation from frontend or spoofed webhook | Tampering | Critical | Never trust client payment status; verify HMAC-SHA256 `razorpay_signature` & raw webhook body with `timingSafeEqual` + idempotency key. | Payment signature & duplicate webhook tests |
| **T-07** | Indirect Prompt Injection via customer order notes / product description | Agentic Hijack | High | Delimit untrusted data, bind agent tools strictly to authenticated `organizationId` + `role`, require human `Approval` for state-changing proposals. | Prompt-injection test suite |
| **T-08** | Unauthorized tool invocation or privilege escalation by AI agent | Elevation of Privilege | Critical | Node.js `/api/internal/tools/*` re-validates user `role` & `organizationId` on every tool call; `ai-service` has zero DB credentials. | Unauthorized tool call tests |
| **T-09** | Unbounded LLM/agent loop exhausting API quota or hanging server | Denial of Service | Medium | `MAX_STEPS=10`, `45s` timeout, rate-limit AI endpoints per user/org, async BullMQ offload, core ERP independent of AI. | Timeout & LLM-down fallback tests |
| **T-10** | Internal Node <-> Python AI spoofing | Spoofing | High | HMAC-SHA256 `X-Internal-Signature` + 60s timestamp window + non-public internal container network in production. | Internal auth rejection test |
| **T-11** | Secret leakage in logs, errors, or frontend bundle | Info Disclosure | High | Redact secrets/tokens in Pino/structlog serializers; generic prod error responses; `VITE_` prefix discipline. | Code review & log inspection |
