import hashlib
import hmac
import time
from typing import Dict

from app.core.config import Settings


def compute_internal_signature(
    secret: str,
    timestamp: str,
    method: str,
    path: str,
    raw_body: str = "",
    org_id: str = "",
    user_id: str = "",
    role: str = "",
) -> str:
    """Computes canonical HMAC-SHA256 signature matching Node.js internalAuth middleware."""
    payload = f"{timestamp}:{method.upper()}:{path}:{raw_body}:{org_id}:{user_id}:{role}"
    return hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()


def build_internal_headers(
    settings: Settings,
    method: str,
    full_path: str,
    raw_body: str = "",
    org_id: str = "",
    user_id: str = "",
    role: str = "",
    request_id: str = "",
) -> Dict[str, str]:
    timestamp = str(int(time.time()))
    signature = compute_internal_signature(
        secret=settings.internal_hmac_secret,
        timestamp=timestamp,
        method=method,
        path=full_path,
        raw_body=raw_body,
        org_id=org_id,
        user_id=user_id,
        role=role,
    )
    headers = {
        "x-internal-token": settings.internal_service_token,
        "x-internal-timestamp": timestamp,
        "x-internal-signature": signature,
        "x-tenant-org-id": org_id,
        "x-tenant-user-id": user_id,
        "x-tenant-role": role,
    }
    if request_id:
        headers["x-request-id"] = request_id
    return headers
