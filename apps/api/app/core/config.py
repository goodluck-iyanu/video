"""Application configuration via pydantic-settings."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    app_name: str = "ClipForge Dev"
    app_version: str = "0.1.0"
    app_secret_key: str = "dev-only-secret-change-in-production-32bytes"
    api_base_url: str = "http://localhost:8000"
    web_base_url: str = "http://localhost:3000"
    cors_origins: str = "http://localhost:3000"

    database_url: str = "sqlite+aiosqlite:///./clipforge_dev.db"
    database_url_sync: str = "sqlite:///./clipforge_dev.db"
    redis_url: str = "redis://localhost:6379/0"

    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    supabase_jwt_secret: str = "dev-jwt-secret-change-me"

    # Configurable AI models (never hardcoded in business logic)
    gemini_api_key: str = ""
    gemini_billing_tier: str = "free"  # "free" | "paid"
    gemini_analysis_model: str = "gemini-3.8-flash"
    gemini_lite_model: str = "gemini-3.5-flash-lite"
    gemini_transcribe_model: str = "gemini-3.5-transcribe"
    gemini_escalation_model: str = "gemini-3.8-flash"

    openai_api_key: str = ""
    openai_transcribe_model: str = "gpt-4o-transcribe"
    openai_text_model: str = "gpt-4o-mini"

    default_transcription_provider: str = "faster_whisper"
    whisper_model_size: str = "small"

    ffmpeg_bin: str = "ffmpeg"
    ffprobe_bin: str = "ffprobe"
    max_upload_mb: int = 2048
    max_concurrent_renders: int = 2
    media_scratch_dir: str = "./tmp/media"

    r2_account_id: str = ""
    r2_endpoint_url: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_bucket_name: str = "clipforge-media-dev"

    paystack_public_key: str = ""
    paystack_secret_key: str = ""
    paystack_webhook_secret: str = ""
    default_currency: str = "NGN"

    sentry_dsn: str = ""
    resend_api_key: str = ""
    email_from: str = "noreply@example.com"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
