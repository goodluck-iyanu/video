"""Database seed helpers for default pricing plans and platform AI model configuration."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.billing import PricingPlan
from app.models.ops import PlatformSetting

DEFAULT_PLANS = [
    {
        "code": "free",
        "name": "Free",
        "currency": "NGN",
        "price_monthly_minor": 0,
        "price_annual_minor": 0,
        "monthly_credits": 5,
        "max_upload_mb": 500,
        "max_duration_sec": 600,
        "watermark_required": True,
        "features_jsonb": {
            "max_resolution": "720p",
            "brand_kits": 0,
            "priority_queue": False,
            "api_access": False,
        },
    },
    {
        "code": "starter",
        "name": "Starter",
        "currency": "NGN",
        "price_monthly_minor": 500000,   # ₦5,000.00
        "price_annual_minor": 4800000,   # ₦48,000.00 (20% off)
        "monthly_credits": 20,
        "max_upload_mb": 1024,
        "max_duration_sec": 1800,
        "watermark_required": False,
        "features_jsonb": {
            "max_resolution": "1080p",
            "brand_kits": 1,
            "priority_queue": False,
            "api_access": False,
        },
    },
    {
        "code": "creator",
        "name": "Creator",
        "currency": "NGN",
        "price_monthly_minor": 1200000,  # ₦12,000.00
        "price_annual_minor": 11520000,  # ₦115,200.00
        "monthly_credits": 60,
        "max_upload_mb": 2048,
        "max_duration_sec": 3600,
        "watermark_required": False,
        "features_jsonb": {
            "max_resolution": "1080p",
            "brand_kits": 3,
            "priority_queue": True,
            "api_access": False,
        },
    },
    {
        "code": "pro",
        "name": "Professional",
        "currency": "NGN",
        "price_monthly_minor": 2500000,  # ₦25,000.00
        "price_annual_minor": 24000000,  # ₦240,000.00
        "monthly_credits": 150,
        "max_upload_mb": 4096,
        "max_duration_sec": 7200,
        "watermark_required": False,
        "features_jsonb": {
            "max_resolution": "4k",
            "brand_kits": 10,
            "priority_queue": True,
            "api_access": True,
            "white_label": True,
        },
    },
]


async def ensure_seed_data(db: AsyncSession) -> None:
    for plan_data in DEFAULT_PLANS:
        existing = await db.execute(
            select(PricingPlan).where(PricingPlan.code == plan_data["code"])
        )
        if not existing.scalar_one_or_none():
            db.add(PricingPlan(**plan_data))

    settings = get_settings()
    ai_cfg = await db.execute(
        select(PlatformSetting).where(PlatformSetting.key == "ai_models")
    )
    if not ai_cfg.scalar_one_or_none():
        db.add(
            PlatformSetting(
                key="ai_models",
                value_jsonb={
                    "primary_provider": "gemini",
                    "gemini_billing_tier": settings.gemini_billing_tier,
                    "gemini_analysis_model": settings.gemini_analysis_model,
                    "gemini_lite_model": settings.gemini_lite_model,
                    "gemini_transcribe_model": settings.gemini_transcribe_model,
                    "gemini_escalation_model": settings.gemini_escalation_model,
                    "openai_transcribe_model": settings.openai_transcribe_model,
                    "openai_text_model": settings.openai_text_model,
                    "default_transcription_provider": settings.default_transcription_provider,
                },
            )
        )
    await db.commit()
