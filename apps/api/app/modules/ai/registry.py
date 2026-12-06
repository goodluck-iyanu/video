"""Dynamic AI provider & model resolver backed by PlatformSetting or environment config."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.ops import PlatformSetting
from app.modules.ai.gemini_provider import GeminiProvider
from app.modules.ai.openai_provider import OpenAIProvider


async def get_ai_model_config(db: AsyncSession) -> dict:
    settings = get_settings()
    defaults = {
        "primary_provider": "gemini",
        "gemini_billing_tier": settings.gemini_billing_tier,
        "gemini_analysis_model": settings.gemini_analysis_model,
        "gemini_lite_model": settings.gemini_lite_model,
        "gemini_transcribe_model": settings.gemini_transcribe_model,
        "gemini_escalation_model": settings.gemini_escalation_model,
        "openai_transcribe_model": settings.openai_transcribe_model,
        "openai_text_model": settings.openai_text_model,
        "default_transcription_provider": settings.default_transcription_provider,
    }
    res = await db.execute(select(PlatformSetting).where(PlatformSetting.key == "ai_models"))
    row = res.scalar_one_or_none()
    if row and isinstance(row.value_jsonb, dict):
        defaults.update(row.value_jsonb)
    return defaults


def build_gemini_provider(cfg: dict) -> GeminiProvider:
    return GeminiProvider(
        billing_tier=cfg.get("gemini_billing_tier"),
        analysis_model=cfg.get("gemini_analysis_model"),
        lite_model=cfg.get("gemini_lite_model"),
        transcribe_model=cfg.get("gemini_transcribe_model"),
    )


def build_openai_provider(cfg: dict) -> OpenAIProvider:
    return OpenAIProvider(
        transcribe_model=cfg.get("openai_transcribe_model"),
        text_model=cfg.get("openai_text_model"),
    )
