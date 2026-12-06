"""Public pricing plans endpoint (dynamic from DB, never hardcoded in frontend)."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.billing import PricingPlan

router = APIRouter(prefix="/plans", tags=["billing"])


class PricingPlanOut(BaseModel):
    code: str
    name: str
    currency: str
    price_monthly_minor: int
    price_annual_minor: int
    monthly_credits: int
    max_upload_mb: int
    max_duration_sec: int
    watermark_required: bool
    features: dict


@router.get("", response_model=list[PricingPlanOut])
async def list_active_plans(db: AsyncSession = Depends(get_db)) -> list[PricingPlanOut]:
    res = await db.execute(
        select(PricingPlan)
        .where(PricingPlan.is_active.is_(True))
        .order_by(PricingPlan.price_monthly_minor.asc())
    )
    plans = res.scalars().all()
    return [
        PricingPlanOut(
            code=p.code,
            name=p.name,
            currency=p.currency,
            price_monthly_minor=p.price_monthly_minor,
            price_annual_minor=p.price_annual_minor,
            monthly_credits=p.monthly_credits,
            max_upload_mb=p.max_upload_mb,
            max_duration_sec=p.max_duration_sec,
            watermark_required=p.watermark_required,
            features=p.features_jsonb,
        )
        for p in plans
    ]
