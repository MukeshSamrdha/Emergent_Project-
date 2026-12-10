import json
from typing import Any, Dict, Optional
import httpx

from app.core.config import Settings
from app.core.security import build_internal_headers


class ToolCallError(Exception):
    def __init__(self, message: str, status_code: int = 500, code: str = "TOOL_ERROR"):
        super().__init__(message)
        self.status_code = status_code
        self.code = code


class BackendToolClient:
    """
    Stateless authenticated client calling Node.js /api/internal/tools/* endpoints.
    Never accesses MongoDB directly; all RBAC & tenant scoping runs in Node.js.
    """

    def __init__(
        self,
        settings: Settings,
        organization_id: str,
        user_id: str,
        role: str,
        execution_id: str,
        transport: Optional[httpx.AsyncBaseTransport] = None,
    ):
        self.settings = settings
        self.organization_id = organization_id
        self.user_id = user_id
        self.role = role
        self.execution_id = execution_id
        self.base_url = settings.backend_internal_url.rstrip("/")
        self.transport = transport

    async def call_tool(
        self,
        tool_path: str,
        agent_name: str,
        payload: Optional[Dict[str, Any]] = None,
    ) -> Any:
        body_dict = {
            "executionId": self.execution_id,
            "agentName": agent_name,
            **(payload or {}),
        }
        raw_body = json.dumps(body_dict, separators=(",", ":"))
        full_url = f"{self.base_url}{tool_path}"
        from urllib.parse import urlparse

        parsed_path = urlparse(full_url).path
        headers = build_internal_headers(
            settings=self.settings,
            method="POST",
            full_path=parsed_path,
            raw_body=raw_body,
            org_id=self.organization_id,
            user_id=self.user_id,
            role=self.role,
        )
        headers["Content-Type"] = "application/json"

        async with httpx.AsyncClient(timeout=15.0, transport=self.transport) as client:
            resp = await client.post(full_url, content=raw_body, headers=headers)

        data = resp.json() if resp.content else {}
        if resp.status_code >= 400:
            err = data.get("error", {})
            raise ToolCallError(
                err.get("message", f"Tool call failed ({resp.status_code})"),
                status_code=resp.status_code,
                code=err.get("code", "TOOL_ERROR"),
            )
        return data.get("data")
