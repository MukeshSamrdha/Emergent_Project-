from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.security import build_internal_headers, compute_internal_signature
from app.main import app

client = TestClient(app)


def test_health_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["service"] == "stockpilot-ai-service"
    assert body["status"] == "up"
    assert "X-Request-Id" in response.headers


def test_request_id_propagation():
    response = client.get("/health", headers={"X-Request-Id": "req_test_abc123"})
    assert response.status_code == 200
    assert response.headers["X-Request-Id"] == "req_test_abc123"


def test_ready_endpoint_handles_unreachable_backend_gracefully():
    response = client.get("/ready")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] in ("ready", "degraded")
    assert "backend_internal" in body


def test_hmac_signature_generation():
    settings = get_settings()
    headers = build_internal_headers(
        settings=settings,
        method="POST",
        full_path="/api/internal/tools/inventory/query",
        raw_body='{"sku":"LED-01"}',
        org_id="org_1",
        user_id="usr_1",
        role="INVENTORY_MANAGER",
    )
    expected = compute_internal_signature(
        secret=settings.internal_hmac_secret,
        timestamp=headers["x-internal-timestamp"],
        method="POST",
        path="/api/internal/tools/inventory/query",
        raw_body='{"sku":"LED-01"}',
        org_id="org_1",
        user_id="usr_1",
        role="INVENTORY_MANAGER",
    )
    assert headers["x-internal-signature"] == expected
    assert headers["x-tenant-org-id"] == "org_1"
