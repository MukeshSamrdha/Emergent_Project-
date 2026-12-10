import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import hmac
import re
from urllib.parse import urlparse
import uuid

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
import httpx

from app.agents.graph import run_agent_workflow
from app.analytics.forecasting import compute_demand_forecast
from app.core.config import get_settings
from app.core.logging import configure_logging, logger
from app.core.security import build_internal_headers, compute_internal_signature
from app.schemas.agent import (
    AgentExecuteRequest,
    AgentExecuteResponse,
    DemandForecastRequest,
    DemandForecastResponse,
)
from app.schemas.common import HealthResponse, ReadinessResponse

SAFE_REQUEST_ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    configure_logging(settings.log_level)
    logger.info("stockpilot_ai_service_starting", env=settings.app_env, port=settings.port)
    yield
    logger.info("stockpilot_ai_service_stopped")


app = FastAPI(
    title="StockPilot AI Service",
    version="0.2.0",
    description="LangChain + LangGraph multi-agent orchestration service for StockPilot",
    lifespan=lifespan,
)


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    incoming = request.headers.get("x-request-id", "")
    request_id = incoming if SAFE_REQUEST_ID.match(incoming) else f"req_{uuid.uuid4().hex}"
    request.state.request_id = request_id
    response = await call_next(request)
    response.headers["X-Request-Id"] = request_id
    return response


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    request_id = getattr(request.state, "request_id", f"req_{uuid.uuid4().hex}")
    logger.error("unhandled_ai_exception", request_id=request_id, error=str(exc))
    return JSONResponse(
        status_code=500,
        content={
            "success": False,
            "error": {"code": "AI_INTERNAL_ERROR", "message": "Unexpected AI service error."},
            "requestId": request_id,
        },
    )


@app.get("/health", response_model=HealthResponse)
async def health():
    settings = get_settings()
    return HealthResponse(
        service="stockpilot-ai-service",
        status="up",
        environment=settings.app_env,
        llm_provider=settings.llm_provider,
        llm_configured=settings.has_llm_key,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )


@app.get("/ready", response_model=ReadinessResponse)
async def ready(request: Request):
    settings = get_settings()
    base = settings.backend_internal_url.rstrip("/")
    parsed = urlparse(f"{base}/health")
    headers = build_internal_headers(
        settings=settings,
        method="GET",
        full_path=parsed.path,
        request_id=getattr(request.state, "request_id", ""),
    )

    backend_status = {"status": "down"}
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            resp = await client.get(f"{base}/health", headers=headers)
            backend_status = {
                "status": "up" if resp.status_code == 200 else "down",
                "httpStatus": resp.status_code,
            }
    except Exception as exc:
        backend_status = {"status": "down", "error": str(exc)}

    is_ready = backend_status["status"] == "up"
    return ReadinessResponse(
        ready=is_ready,
        status="ready" if is_ready else "degraded",
        backend_internal=backend_status,
        llm_configured=settings.has_llm_key,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )


async def _verify_incoming_internal_auth(request: Request) -> None:
    settings = get_settings()
    token = request.headers.get("x-internal-token", "")
    ts_str = request.headers.get("x-internal-timestamp", "")
    sig = request.headers.get("x-internal-signature", "")

    if not token or not ts_str or not sig:
        raise HTTPException(status_code=401, detail="Missing internal authentication headers")

    if not hmac.compare_digest(token, settings.internal_service_token):
        raise HTTPException(status_code=403, detail="Invalid internal service token")

    raw_bytes = await request.body()
    expected = compute_internal_signature(
        secret=settings.internal_hmac_secret,
        timestamp=ts_str,
        method=request.method,
        path=request.url.path,
        raw_body=raw_bytes.decode("utf-8") if raw_bytes else "",
        org_id=request.headers.get("x-tenant-org-id", ""),
        user_id=request.headers.get("x-tenant-user-id", ""),
        role=request.headers.get("x-tenant-role", ""),
    )
    if not hmac.compare_digest(sig, expected):
        raise HTTPException(status_code=403, detail="Invalid internal HMAC signature")


@app.post("/v1/agent/execute", response_model=AgentExecuteResponse)
async def execute_agent(payload: AgentExecuteRequest, request: Request):
    await _verify_incoming_internal_auth(request)
    settings = get_settings()
    try:
        return await asyncio.wait_for(
            run_agent_workflow(payload, settings),
            timeout=float(settings.agent_timeout_seconds),
        )
    except asyncio.TimeoutError:
        return JSONResponse(
            status_code=504,
            content={
                "success": False,
                "error": {"code": "AGENT_TIMEOUT", "message": "Agent workflow execution timed out."},
            },
        )


@app.post("/v1/analytics/forecast-demand", response_model=DemandForecastResponse)
async def forecast_demand(payload: DemandForecastRequest, request: Request):
    await _verify_incoming_internal_auth(request)
    return compute_demand_forecast(
        product_id=payload.product_id,
        horizon_days=payload.horizon_days,
        historical_series=payload.historical_series,
    )
