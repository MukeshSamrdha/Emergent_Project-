from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=4000)


class AgentExecuteRequest(BaseModel):
    execution_id: str = Field(..., min_length=8, max_length=64)
    organization_id: str = Field(..., min_length=8, max_length=64)
    user_id: str = Field(..., min_length=8, max_length=64)
    role: str = Field(..., min_length=2, max_length=64)
    message: str = Field(..., min_length=1, max_length=2000)
    mode: Literal["CHAT", "ORDER_PARSE"] = "CHAT"
    customer_id: Optional[str] = None
    history: List[ChatTurn] = Field(default_factory=list)


class AgentExecuteResponse(BaseModel):
    execution_id: str
    primary_agent: str
    route: List[str]
    reply: str
    approval_ids: List[str] = Field(default_factory=list)
    recommendations: List[Dict[str, Any]] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    token_usage: Dict[str, int] = Field(
        default_factory=lambda: {"promptTokens": 0, "completionTokens": 0, "totalTokens": 0}
    )
    mode_used: str = "deterministic_graph"
    data: Dict[str, Any] = Field(default_factory=dict)


class HistoricalSalePoint(BaseModel):
    date: str
    quantity: float = Field(..., ge=0)
    revenue: float = Field(default=0.0, ge=0)


class DemandForecastRequest(BaseModel):
    product_id: str = Field(..., min_length=8, max_length=64)
    horizon_days: int = Field(default=14, ge=1, le=90)
    historical_series: List[HistoricalSalePoint] = Field(default_factory=list)


class DemandForecastResponse(BaseModel):
    product_id: str
    horizon_days: int
    is_prediction: bool = True
    historical_days_analyzed: int
    mean_daily_demand: float
    trend_slope_per_day: float
    forecast_total_units: float
    lower_bound_units: float
    upper_bound_units: float
    factors: List[str]
    disclaimer: str = "Statistical estimate based on historical sales; not guaranteed."
