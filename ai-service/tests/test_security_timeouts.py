import asyncio
import json
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.core.security import build_internal_headers
from app.main import app


def test_agent_timeout_returns_504(monkeypatch):
    async def slow_workflow(*_args, **_kwargs):
        await asyncio.sleep(1.5)

    monkeypatch.setattr("app.main.run_agent_workflow", slow_workflow)
    monkeypatch.setattr(
        "app.main.get_settings",
        lambda: Settings(agent_timeout_seconds=5),
    )

    # Override wait_for timeout cleanly via patched Settings-like object
    class FastTimeoutSettings(Settings):
        agent_timeout_seconds: float = 0.05

    monkeypatch.setattr("app.main.get_settings", lambda: FastTimeoutSettings())

    settings = get_settings()
    body = json.dumps(
        {
            "execution_id": "660000000000000000000555",
            "organization_id": "660000000000000000000001",
            "user_id": "660000000000000000000002",
            "role": "BUSINESS_OWNER",
            "message": "Summarize business performance",
        },
        separators=(",", ":"),
    )
    headers = build_internal_headers(
        settings=settings,
        method="POST",
        full_path="/v1/agent/execute",
        raw_body=body,
        org_id="660000000000000000000001",
        user_id="660000000000000000000002",
        role="BUSINESS_OWNER",
    )
    headers["Content-Type"] = "application/json"

    client = TestClient(app)
    res = client.post("/v1/agent/execute", content=body, headers=headers)
    assert res.status_code == 504
    assert res.json()["error"]["code"] == "AGENT_TIMEOUT"
