# StockPilot — Environment Variables Reference

**Version:** 1.0 (Stage 1 Baseline)  
> **Security Rule:** Never commit `.env` files or actual secrets to Git. Only `.env.example` templates are committed.

---

## 1. Core Backend (`backend/.env`)

| Variable | Required | Example / Default | Purpose |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | Yes | `development` | Runtime mode (`development`, `test`, `production`) |
| `PORT` | Yes | `5000` | Express HTTP port |
| `MONGODB_URI` | Yes | `mongodb://localhost:27017/stockpilot?replicaSet=rs0` | MongoDB connection string |
| `REDIS_URL` | Yes | `redis://localhost:6379` | Redis URI for BullMQ and caching |
| `JWT_ACCESS_SECRET` | Yes | `<64-char-random-hex>` | Access token signing secret |
| `JWT_ACCESS_EXPIRES_IN` | Yes | `15m` | Access token TTL |
| `JWT_REFRESH_EXPIRES_DAYS` | Yes | `7` | Refresh session TTL in days |
| `COOKIE_SECURE` | Yes | `false` (`true` in prod) | HTTPS-only cookie flag |
| `CORS_ALLOWED_ORIGINS` | Yes | `http://localhost:5173` | Comma-separated allowed frontend origins |
| `AI_SERVICE_URL` | Yes | `http://localhost:8000` | Python AI service base URL |
| `INTERNAL_SERVICE_TOKEN` | Yes | `<64-char-random-hex>` | Shared token for Node <-> Python internal auth |
| `INTERNAL_HMAC_SECRET` | Yes | `<64-char-random-hex>` | HMAC secret signing internal requests |
| `RAZORPAY_KEY_ID` | Optional | `rzp_test_...` | Razorpay test/live key ID |
| `RAZORPAY_KEY_SECRET` | Optional | `<secret>` | Razorpay secret for server-side signature verify |
| `RAZORPAY_WEBHOOK_SECRET` | Optional | `<secret>` | Razorpay webhook HMAC verification secret |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `EMAIL_FROM` | Optional | `localhost` / `1025` | Outbound email transport (dev fallback logs emails) |
| `APP_BASE_URL` | Yes | `http://localhost:5173` | Frontend URL for verification/reset links |

---

## 2. Python AI Service (`ai-service/.env`)

| Variable | Required | Example / Default | Purpose |
| :--- | :--- | :--- | :--- |
| `APP_ENV` | Yes | `development` | Runtime environment |
| `PORT` | Yes | `8000` | FastAPI listen port |
| `BACKEND_INTERNAL_URL` | Yes | `http://localhost:5000/api/internal` | Node.js internal tool API URL |
| `INTERNAL_SERVICE_TOKEN` | Yes | `<same-as-backend>` | Service-to-service token |
| `INTERNAL_HMAC_SECRET` | Yes | `<same-as-backend>` | HMAC signing secret |
| `LLM_PROVIDER` | Yes | `gemini` or `openai` | Active LangChain provider adapter |
| `LLM_MODEL` | Yes | `gemini-2.5-flash` / `gpt-4o-mini` | Primary reasoning model |
| `GEMINI_API_KEY` | Conditional | `<secret>` | Google Gemini API key (if `LLM_PROVIDER=gemini`) |
| `OPENAI_API_KEY` | Conditional | `<secret>` | OpenAI API key (if `LLM_PROVIDER=openai`) |
| `AGENT_MAX_STEPS` | Yes | `10` | Max LangGraph supervisor iterations |
| `AGENT_TIMEOUT_SECONDS` | Yes | `45` | Max graph execution timeout |

---

## 3. Frontend (`frontend/.env`)

| Variable | Required | Example / Default | Purpose |
| :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Yes | `http://localhost:5000/api/v1` | Backend REST API URL |
| `VITE_RAZORPAY_KEY_ID` | Optional | `rzp_test_...` | Public Razorpay key ID for checkout widget |
