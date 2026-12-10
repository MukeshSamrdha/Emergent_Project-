from functools import lru_cache
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = Field(default="development")
    port: int = Field(default=8000)
    backend_internal_url: str = Field(default="http://localhost:5000/api/internal")
    internal_service_token: str = Field(default="dev-internal-service-token-change-prod")
    internal_hmac_secret: str = Field(default="dev-internal-hmac-secret-change-prod")
    llm_provider: str = Field(default="gemini")
    llm_model: str = Field(default="gemini-2.5-flash")
    gemini_api_key: str = Field(default="")
    openai_api_key: str = Field(default="")
    agent_max_steps: int = Field(default=10, ge=1, le=25)
    agent_timeout_seconds: int = Field(default=45, ge=5, le=180)
    log_level: str = Field(default="INFO")

    @property
    def has_llm_key(self) -> bool:
        if self.llm_provider.lower() == "openai":
            return bool(self.openai_api_key.strip())
        return bool(self.gemini_api_key.strip())


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if settings.app_env == "production" and (
        "dev-internal" in settings.internal_service_token
        or "dev-internal" in settings.internal_hmac_secret
    ):
        raise RuntimeError("Production AI service cannot use default development internal secrets.")
    return settings
