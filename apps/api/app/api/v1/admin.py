"""Secure Admin Dashboard API: metrics, user/credit/plan management, AI model settings, and audit logs."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import AuthContext, require_admin
from app.models.billing import CreditBalance, Payment, PricingPlan, Subscription
from app.models.editing import Clip, RenderingJob
from app.models.identity import User
from app.models.media import StorageRecord, Video
from app.models.ops import APIUsage, AuditLog, PlatformSetting, SupportTicket
from app.modules.ai.registry import get_ai_model_config
from app.services.credits import grant_credits

router = APIRouter(prefix="/admin", tags=["admin"])


class AdminUserUpdate(BaseModel):
    status: str | None = Field(default=None, pattern="^(active|suspended)$")
    suspended_reason: str | None = None
    role: str | None = Field(default=None, pattern="^(user|moderator|admin|super_admin)$")
    credit_adjustment: int | None = None
    adjustment_reason: str | None = None


class AdminPlanUpdate(BaseModel):
    price_monthly_minor: int | None = Field(default=None, ge=0)
    price_annual_minor: int | None = Field(default=None, ge=0)
    monthly_credits: int | None = Field(default=None, ge=0)
    max_upload_mb: int | None = Field(default=None, ge=50)
    max_duration_sec: int | None = Field(default=None, ge=60)
    is_active: bool | None = None


class AdminAISettingsUpdate(BaseModel):
    primary_provider: str | None = Field(default=None, pattern="^(gemini|openai)$")
    gemini_analysis_model: str | None = None
    gemini_lite_model: str | None = None
    gemini_transcribe_model: str | None = None
    gemini_escalation_model: str | None = None
    openai_transcribe_model: str | None = None
    openai_text_model: str | None = None
    default_transcription_provider: str | None = Field(default=None, pattern="^(faster_whisper|gemini|openai)$")


def _record_audit(
    db: AsyncSession,
    *,
    auth: AuthContext,
    action: str,
    target_type: str,
    target_id: str,
    request: Request,
    metadata: dict | None = None,
) -> None:
    db.add(
        AuditLog(
            actor_id=auth.user_id,
            actor_role=auth.role,
            action=action,
            target_type=target_type,
            target_id=target_id,
            ip_address=request.client.host if request.client else None,
            metadata_jsonb=metadata or {},
        )
    )


@router.get("/overview")
async def admin_overview(
    _auth: AuthContext = Depends(require_admin()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    total_users = await db.scalar(select(func.count(User.id)))
    active_subs = await db.scalar(
        select(func.count(Subscription.id)).where(Subscription.status == "active")
    )
    revenue_minor = await db.scalar(
        select(func.coalesce(func.sum(Payment.amount_minor), 0)).where(Payment.status == "success")
    )
    failed_payments = await db.scalar(
        select(func.count(Payment.id)).where(Payment.status == "failed")
    )
    total_videos = await db.scalar(select(func.count(Video.id)))
    total_clips = await db.scalar(select(func.count(Clip.id)))
    ai_cost_usd = await db.scalar(select(func.coalesce(func.sum(APIUsage.estimated_cost_usd), 0)))
    storage_bytes = await db.scalar(
        select(func.coalesce(func.sum(StorageRecord.size_bytes), 0)).where(StorageRecord.deleted_at.is_(None))
    )
    queued_jobs = await db.scalar(
        select(func.count(RenderingJob.id)).where(RenderingJob.status.in_(["queued", "running"]))
    )
    failed_jobs = await db.scalar(
        select(func.count(RenderingJob.id)).where(RenderingJob.status == "failed")
    )
    open_tickets = await db.scalar(
        select(func.count(SupportTicket.id)).where(SupportTicket.status == "open")
    )

    return {
        "total_users": int(total_users or 0),
        "active_subscriptions": int(active_subs or 0),
        "verified_revenue_minor": int(revenue_minor or 0),
        "failed_payments": int(failed_payments or 0),
        "total_videos": int(total_videos or 0),
        "total_clips": int(total_clips or 0),
        "ai_cost_usd": float(ai_cost_usd or 0.0),
        "storage_bytes": int(storage_bytes or 0),
        "queued_jobs": int(queued_jobs or 0),
        "failed_jobs": int(failed_jobs or 0),
        "open_tickets": int(open_tickets or 0),
        "system_health": "healthy",
    }


@router.get("/users")
async def admin_list_users(
    _auth: AuthContext = Depends(require_admin()),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    res = await db.execute(
        select(User, CreditBalance)
        .outerjoin(CreditBalance, CreditBalance.owner_id == User.id)
        .order_by(User.created_at.desc())
        .limit(100)
    )
    return [
        {
            "id": str(u.id),
            "email": u.email,
            "role": u.role,
            "status": u.status,
            "available_credits": bal.available_credits if bal else 0,
            "created_at": u.created_at.isoformat(),
        }
        for u, bal in res.all()
    ]


@router.patch("/users/{user_id}")
async def admin_update_user(
    user_id: uuid.UUID,
    body: AdminUserUpdate,
    request: Request,
    auth: AuthContext = Depends(require_admin()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if body.status is not None:
        user.status = body.status
        user.suspended_reason = body.suspended_reason if body.status == "suspended" else None
    if body.role is not None:
        user.role = body.role

    if body.credit_adjustment is not None and body.credit_adjustment != 0:
        if not body.adjustment_reason:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="adjustment_reason is required when adjusting credits",
            )
        if body.credit_adjustment > 0:
            await grant_credits(
                db,
                owner_id=user.id,
                amount=body.credit_adjustment,
                tx_type="admin_adjust",
                idempotency_key=f"admin-adj:{uuid.uuid4()}",
                reason=body.adjustment_reason,
                actor_id=auth.user_id,
            )

    _record_audit(
        db,
        auth=auth,
        action="admin.user.update",
        target_type="user",
        target_id=str(user.id),
        request=request,
        metadata=body.model_dump(exclude_none=True),
    )
    await db.commit()
    return {"id": str(user.id), "status": user.status, "role": user.role}


@router.patch("/plans/{plan_code}")
async def admin_update_plan(
    plan_code: str,
    body: AdminPlanUpdate,
    request: Request,
    auth: AuthContext = Depends(require_admin()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    res = await db.execute(select(PricingPlan).where(PricingPlan.code == plan_code))
    plan = res.scalar_one_or_none()
    if not plan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found")

    for field, value in body.model_dump(exclude_none=True).items():
        setattr(plan, field, value)

    _record_audit(
        db,
        auth=auth,
        action="admin.plan.update",
        target_type="pricing_plan",
        target_id=plan_code,
        request=request,
        metadata=body.model_dump(exclude_none=True),
    )
    await db.commit()
    return {"code": plan.code, "price_monthly_minor": plan.price_monthly_minor, "monthly_credits": plan.monthly_credits}


@router.get("/settings/ai")
async def admin_get_ai_settings(
    _auth: AuthContext = Depends(require_admin()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return await get_ai_model_config(db)


@router.patch("/settings/ai")
async def admin_update_ai_settings(
    body: AdminAISettingsUpdate,
    request: Request,
    auth: AuthContext = Depends(require_admin()),
    db: AsyncSession = Depends(get_db),
) -> dict:
    current = await get_ai_model_config(db)
    updates = body.model_dump(exclude_none=True)
    current.update(updates)

    row = await db.get(PlatformSetting, "ai_models")
    if row is None:
        row = PlatformSetting(key="ai_models", value_jsonb=current, updated_by=auth.user_id)
        db.add(row)
    else:
        row.value_jsonb = current
        row.updated_by = auth.user_id

    _record_audit(
        db,
        auth=auth,
        action="admin.ai_settings.update",
        target_type="platform_setting",
        target_id="ai_models",
        request=request,
        metadata=updates,
    )
    await db.commit()
    return current


@router.get("/jobs")
async def admin_list_jobs(
    _auth: AuthContext = Depends(require_admin()),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    res = await db.execute(select(RenderingJob).order_by(RenderingJob.created_at.desc()).limit(50))
    return [
        {
            "id": str(j.id),
            "clip_id": str(j.clip_id),
            "status": j.status,
            "progress_pct": j.progress_pct,
            "error_message": j.error_message,
            "created_at": j.created_at.isoformat(),
        }
        for j in res.scalars().all()
    ]


@router.get("/audit-logs")
async def admin_list_audit_logs(
    _auth: AuthContext = Depends(require_admin()),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    res = await db.execute(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(100))
    return [
        {
            "id": str(a.id),
            "actor_role": a.actor_role,
            "action": a.action,
            "target_type": a.target_type,
            "target_id": a.target_id,
            "metadata": a.metadata_jsonb,
            "created_at": a.created_at.isoformat(),
        }
        for a in res.scalars().all()
    ]
