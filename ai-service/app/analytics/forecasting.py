from typing import Any, Dict, List
import numpy as np

from app.schemas.agent import DemandForecastResponse, HistoricalSalePoint


def compute_demand_forecast(
    product_id: str,
    horizon_days: int,
    historical_series: List[HistoricalSalePoint],
) -> DemandForecastResponse:
    """
    Deterministic linear-trend + standard-error forecast over historical daily sales.
    Explicitly separates statistical estimation from guaranteed actuals.
    """
    if not historical_series:
        return DemandForecastResponse(
            product_id=product_id,
            horizon_days=horizon_days,
            is_prediction=True,
            historical_days_analyzed=0,
            mean_daily_demand=0.0,
            trend_slope_per_day=0.0,
            forecast_total_units=0.0,
            lower_bound_units=0.0,
            upper_bound_units=0.0,
            factors=["No historical sales records found for this product in the lookback window."],
        )

    quantities = np.array([float(p.quantity) for p in historical_series], dtype=float)
    n = len(quantities)
    mean_daily = float(np.mean(quantities))
    std_daily = float(np.std(quantities, ddof=1)) if n > 1 else mean_daily * 0.25

    if n >= 3:
        x = np.arange(n, dtype=float)
        slope, intercept = np.polyfit(x, quantities, 1)
        slope = float(slope)
        future_x = np.arange(n, n + horizon_days, dtype=float)
        projected_daily = np.maximum(0.0, slope * future_x + float(intercept))
        forecast_total = float(np.sum(projected_daily))
    else:
        slope = 0.0
        forecast_total = mean_daily * horizon_days

    margin = 1.645 * std_daily * float(np.sqrt(horizon_days))
    lower = max(0.0, forecast_total - margin)
    upper = forecast_total + margin

    direction = "upward" if slope > 0.05 else ("downward" if slope < -0.05 else "stable")
    factors = [
        f"Analyzed {n} historical active sales day(s)",
        f"Historical mean daily demand: {mean_daily:.2f} units/day",
        f"Observed demand trend: {direction} ({slope:+.3f} units/day)",
        "90% confidence interval derived from historical standard deviation",
    ]

    return DemandForecastResponse(
        product_id=product_id,
        horizon_days=horizon_days,
        is_prediction=True,
        historical_days_analyzed=n,
        mean_daily_demand=round(mean_daily, 2),
        trend_slope_per_day=round(slope, 4),
        forecast_total_units=round(forecast_total, 2),
        lower_bound_units=round(lower, 2),
        upper_bound_units=round(upper, 2),
        factors=factors,
    )


def detect_inventory_anomalies(movements: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Detects statistically unusual stock movement magnitudes using robust Modified Z-Score
    (Median Absolute Deviation) so an extreme spike cannot mask itself.
    """
    if len(movements) < 4:
        return []

    magnitudes = np.array([abs(float(m.get("quantityDelta", 0))) for m in movements], dtype=float)
    median = float(np.median(magnitudes))
    abs_dev = np.abs(magnitudes - median)
    mad = float(np.median(abs_dev))

    anomalies = []
    for m, mag in zip(movements, magnitudes):
        if mad > 1e-6:
            score = 0.6745 * (mag - median) / mad
            is_outlier = score >= 3.5
        else:
            # Fallback when >= 50% of values are identical
            baseline = max(1.0, median)
            score = (mag - median) / baseline
            is_outlier = mag > baseline * 3.0

        if is_outlier:
            anomalies.append(
                {
                    "transactionId": str(m.get("_id", "")),
                    "type": m.get("type"),
                    "quantityDelta": m.get("quantityDelta"),
                    "zScore": round(float(score), 2),
                    "reason": m.get("reason", ""),
                    "createdAt": m.get("createdAt"),
                }
            )
    return anomalies
