"""Current user profile, credits, active plan, and storage summary."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import AuthContext, get_current_auth
from app.models.billing import CreditBalance, PricingPlan, Subscription
from app.models.identity import Profile
from app.models.media import StorageRecord
from app.models.ops import Notification
from app.services.provisioning import ensure_user_provisioned

router = APIRouter(prefix="/me", tags=["profile"])


class MeUpdate(BaseModel):
    display_name: str | None = None
    timezone: str | None = None
    locale: str | None = None
    preferred_currency: str | None = None
    marketing_opt_in: bool | None = None


@router.get("")
async def get_me(
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    user = await ensure_user_provisioned(
        db,
        user_id=auth.user_id,
        email=auth.email or f"{auth.user_id}@user.local",
        role=auth.role,
    )
    prof_res = await db.execute(select(Profile).where(Profile.user_id == user.id))
    profile = prof_res.scalar_one_or_none()

    bal_res = await db.execute(select(CreditBalance).where(CreditBalance.owner_id == user.id))
    balance = bal_res.scalar_one_or_none()

    sub_res = await db.execute(
        select(Subscription, PricingPlan)
        .join(PricingPlan, Subscription.plan_id == PricingPlan.id)
        .where(Subscription.user_id == user.id, Subscription.status == "active")
        .order_by(Subscription.created_at.desc())
    )
    sub_row = sub_res.first()

    unread_count = await db.scalar(
        select(func.count(Notification.id)).where(
            Notification.user_id == user.id, Notification.read_at.is_(None)
        )
    )
    storage_bytes = await db.scalar(
        select(func.coalesce(func.sum(StorageRecord.size_bytes), 0)).where(
            StorageRecord.owner_id == user.id, StorageRecord.deleted_at.is_(None)
        )
    )

    return {
        "user": {"id": str(user.id), "email": user.email, "role": user.role, "status": user.status},
        "profile": {
            "display_name": profile.display_name if profile else "",
            "timezone": profile.timezone if profile else "UTC",
            "locale": profile.locale if profile else "en",
            "preferred_currency": profile.preferred_currency if profile else "NGN",
            "marketing_opt_in": profile.marketing_opt_in if profile else False,
        },
        "credits": {
            "available": balance.available_credits if balance else 0,
            "reserved": balance.reserved_credits if balance else 0,
        },
        "plan": {
            "code": sub_row[1].code if sub_row else "free",
            "name": sub_row[1].name if sub_row else "Free",
            "watermark_required": sub_row[1].watermark_required if sub_row else True,
            "max_upload_mb": sub_row[1].max_upload_mb if sub_row else 500,
            "max_duration_sec": sub_row[1].max_duration_sec if sub_row else 600,
        },
        "unread_notifications": int(unread_count or 0),
        "storage_used_bytes": int(storage_bytes or 0),
    }


@router.patch("")
async def update_me(
    body: MeUpdate,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await ensure_user_provisioned(
        db,
        user_id=auth.user_id,
        email=auth.email or f"{auth.user_id}@user.local",
        role=auth.role,
    )
    prof_res = await db.execute(select(Profile).where(Profile.user_id == auth.user_id))
    profile = prof_res.scalar_one()
    if body.display_name is not None:
        profile.display_name = body.display_name.strip()[:120]
    if body.timezone is not None:
        profile.timezone = body.timezone.strip()[:64]
    if body.locale is not None:
        profile.locale = body.locale.strip()[:16]
    if body.preferred_currency is not None and len(body.preferred_currency.strip()) == 3:
        profile.preferred_currency = body.preferred_currency.strip().upper()
    if body.marketing_opt_in is not None:
        profile.marketing_opt_in = body.marketing_opt_in
    await db.commit()
    return {"status": "updated"}
