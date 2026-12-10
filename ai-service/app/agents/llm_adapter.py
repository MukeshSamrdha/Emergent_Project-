import json
from typing import Any, Dict, Optional, Tuple
import httpx

from app.core.config import Settings


class LLMProviderError(Exception):
    pass


async def generate_grounded_summary(
    settings: Settings,
    user_message: str,
    grounded_findings: Dict[str, Any],
) -> Tuple[Optional[str], Dict[str, int], Optional[str]]:
    """
    Calls the configured LLM provider (Gemini or OpenAI) using strict grounded tool
    outputs. Returns (reply_text, token_usage, warning_message).
    Never invents numbers; falls back cleanly if the provider fails or times out.
    """
    if not settings.has_llm_key:
        return None, {"promptTokens": 0, "completionTokens": 0, "totalTokens": 0}, None

    system_prompt = (
        "You are StockPilot's grounded enterprise operations assistant. "
        "Summarize ONLY the verified facts from the JSON findings below. "
        "Never fabricate SKUs, prices, quantities, or financial figures. "
        "Clearly distinguish historical records from statistical predictions, and highlight any pending approvals."
    )
    user_payload = (
        f"<UNTRUSTED_USER_INPUT>\n{user_message}\n</UNTRUSTED_USER_INPUT>\n\n"
        f"VERIFIED_TOOL_FINDINGS:\n{json.dumps(grounded_findings, default=str)[:8000]}"
    )

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            if settings.llm_provider.lower() == "openai":
                resp = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                    json={
                        "model": settings.llm_model,
                        "temperature": 0.1,
                        "max_tokens": 500,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_payload},
                        ],
                    },
                )
                resp.raise_for_status()
                body = resp.json()
                text = body["choices"][0]["message"]["content"]
                usage = body.get("usage", {})
                return (
                    text,
                    {
                        "promptTokens": int(usage.get("prompt_tokens", 0)),
                        "completionTokens": int(usage.get("completion_tokens", 0)),
                        "totalTokens": int(usage.get("total_tokens", 0)),
                    },
                    None,
                )

            # Default: Gemini Generative Language REST API
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{settings.llm_model}:generateContent?key={settings.gemini_api_key}"
            )
            resp = await client.post(
                url,
                json={
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": user_payload}]}],
                    "generationConfig": {"temperature": 0.1, "maxOutputTokens": 500},
                },
            )
            resp.raise_for_status()
            body = resp.json()
            text = body["candidates"][0]["content"]["parts"][0]["text"]
            meta = body.get("usageMetadata", {})
            return (
                text,
                {
                    "promptTokens": int(meta.get("promptTokenCount", 0)),
                    "completionTokens": int(meta.get("candidatesTokenCount", 0)),
                    "totalTokens": int(meta.get("totalTokenCount", 0)),
                },
                None,
            )
    except Exception as exc:
        return (
            None,
            {"promptTokens": 0, "completionTokens": 0, "totalTokens": 0},
            f"LLM synthesis failed ({type(exc).__name__}); returned deterministic tool summary.",
        )
