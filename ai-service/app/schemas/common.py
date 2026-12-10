from typing import Any, Dict, Optional
from pydantic import BaseModel


class HealthResponse(BaseModel):
    service: str
    status: str
    environment: str
    llm_provider: str
    llm_configured: bool
    timestamp: str


class ReadinessResponse(BaseModel):
    ready: bool
    status: str
    backend_internal: Dict[str, Any]
    llm_configured: bool
    timestamp: str
    details: Optional[str] = None
