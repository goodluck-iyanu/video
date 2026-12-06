"""Auto-provisioning for authenticated users (User, Profile, Free Subscription, initial credits)."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.billing import PricingPlan, Subscription
from app.models.identity import Profile, User
from app.services.credits import grant_credits


async def ensure_user_provisioned(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    email: str,
    display_name: str = "",
    role: str = "user",
) -> User:
    res = await db.execute(select(User).where(User.id == user_id))
    user = res.scalar_one_or_none()
    if user is None:
        user = User(id=user_id, email=email, role=role, status="active")
        db.add(user)
        await db.flush()

        profile = Profile(
            user_id=user.id,
            display_name=display_name or email.split("@")[0],
            preferred_currency="NGN",
        )
        db.add(profile)

        plan_res = await db.execute(select(PricingPlan).where(PricingPlan.code == "free"))
        free_plan = plan_res.scalar_one_or_none()
        if free_plan:
            now = datetime.now(UTC)
            db.add(
                Subscription(
                    user_id=user.id,
                    plan_id=free_plan.id,
                    provider="system",
                    billing_cycle="monthly",
                    status="active",
                    current_period_start=now,
                    current_period_end=now + timedelta(days=30),
                )
            )
            if free_plan.monthly_credits > 0:
                await grant_credits(
                    db,
                    owner_id=user.id,
                    amount=free_plan.monthly_credits,
                    tx_type="grant",
                    idempotency_key=f"signup-grant:{user.id}",
                    reason="Initial Free tier monthly credits",
                )
        await db.commit()
    return user
