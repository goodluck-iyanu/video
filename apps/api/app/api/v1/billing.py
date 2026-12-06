"""Credits ledger, Paystack initialization/verification, webhooks, and billing history API."""

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import AuthContext, get_current_auth, verify_paystack_signature
from app.models.billing import (
    CreditBalance,
    CreditTransaction,
    Payment,
    PaymentWebhook,
    PricingPlan,
    Subscription,
)
from app.models.ops import Notification
from app.services.credits import ensure_credit_balance, grant_credits
from app.services.payments import PaystackProvider
from app.services.provisioning import ensure_user_provisioned

router = APIRouter(tags=["billing"])

CREDIT_TOPUP_PACKS: dict[str, dict] = {
    "pack_25": {
        "code": "pack_25", "name": "25 Credits Top-Up", "credits": 25, "amount_minor": 600000, "currency": "NGN",
    },
    "pack_75": {
        "code": "pack_75", "name": "75 Credits Top-Up", "credits": 75, "amount_minor": 1500000, "currency": "NGN",
    },
    "pack_200": {
        "code": "pack_200", "name": "200 Credits Top-Up", "credits": 200, "amount_minor": 3500000, "currency": "NGN",
    },
}


class PaymentInitRequest(BaseModel):
    purpose: str = Field(pattern="^(subscription|credit_topup)$")
    plan_code: str | None = None
    billing_cycle: str = Field(default="monthly", pattern="^(monthly|annual)$")
    pack_code: str | None = None
    callback_url: str | None = None


def get_payment_provider() -> PaystackProvider:
    return PaystackProvider()


@router.get("/credits/packs")
async def list_credit_packs() -> list[dict]:
    return list(CREDIT_TOPUP_PACKS.values())


@router.get("/credits/balance")
async def get_credits_and_ledger(
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await ensure_user_provisioned(
        db,
        user_id=auth.user_id,
        email=auth.email or f"{auth.user_id}@user.local",
        role=auth.role,
    )
    bal: CreditBalance = await ensure_credit_balance(db, auth.user_id)
    tx_res = await db.execute(
        select(CreditTransaction)
        .where(CreditTransaction.owner_id == auth.user_id)
        .order_by(CreditTransaction.created_at.desc())
        .limit(50)
    )
    return {
        "available_credits": bal.available_credits,
        "reserved_credits": bal.reserved_credits,
        "transactions": [
            {
                "id": str(t.id),
                "delta": t.delta,
                "balance_after": t.balance_after,
                "tx_type": t.tx_type,
                "reason": t.reason,
                "created_at": t.created_at.isoformat(),
            }
            for t in tx_res.scalars().all()
        ],
    }


@router.post("/payments/initialize")
async def initialize_payment(
    body: PaymentInitRequest,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
    provider: PaystackProvider = Depends(get_payment_provider),
) -> dict:
    user = await ensure_user_provisioned(
        db,
        user_id=auth.user_id,
        email=auth.email or f"{auth.user_id}@user.local",
        role=auth.role,
    )

    plan_id: uuid.UUID | None = None
    plan_code_remote: str | None = None
    credits_purchased: int | None = None
    currency = "NGN"
    amount_minor = 0

    if body.purpose == "subscription":
        if not body.plan_code or body.plan_code == "free":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Valid paid plan_code required")
        p_res = await db.execute(
            select(PricingPlan).where(PricingPlan.code == body.plan_code, PricingPlan.is_active.is_(True))
        )
        plan = p_res.scalar_one_or_none()
        if not plan:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found")
        plan_id = plan.id
        currency = plan.currency
        amount_minor = plan.price_annual_minor if body.billing_cycle == "annual" else plan.price_monthly_minor
        plan_code_remote = (
            plan.paystack_plan_code_annual if body.billing_cycle == "annual" else plan.paystack_plan_code_monthly
        )
        credits_purchased = plan.monthly_credits
    else:
        pack = CREDIT_TOPUP_PACKS.get(body.pack_code or "")
        if not pack:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Credit pack not found")
        amount_minor = int(pack["amount_minor"])
        currency = str(pack["currency"])
        credits_purchased = int(pack["credits"])

    reference = f"cf_{uuid.uuid4().hex[:20]}"
    payment = Payment(
        user_id=user.id,
        provider="paystack",
        reference=reference,
        amount_minor=amount_minor,
        currency=currency,
        purpose=body.purpose,
        status="pending",
        plan_id=plan_id,
        credits_purchased=credits_purchased,
        metadata_jsonb={"billing_cycle": body.billing_cycle, "plan_code": body.plan_code, "pack_code": body.pack_code},
    )
    db.add(payment)
    await db.commit()

    settings = get_settings()
    callback = body.callback_url or f"{settings.web_base_url}/dashboard/billing"
    try:
        init_res = await provider.initialize_transaction(
            email=user.email,
            amount_minor=amount_minor,
            currency=currency,
            reference=reference,
            callback_url=callback,
            metadata={"user_id": str(user.id), "purpose": body.purpose},
            plan_code=plan_code_remote,
        )
    except Exception as exc:
        payment.status = "failed"
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Paystack initialization failed: {exc}",
        ) from exc

    return {
        "reference": init_res.reference,
        "authorization_url": init_res.authorization_url,
        "amount_minor": amount_minor,
        "currency": currency,
    }


async def _fulfill_verified_payment(db: AsyncSession, payment: Payment, customer_code: str | None = None) -> None:
    if payment.status == "success":
        return

    now = datetime.now(UTC)
    payment.status = "success"
    payment.verified_at = now

    if payment.purpose == "subscription" and payment.plan_id:
        plan = await db.get(PricingPlan, payment.plan_id)
        cycle = str((payment.metadata_jsonb or {}).get("billing_cycle", "monthly"))
        days = 365 if cycle == "annual" else 30

        # Deactivate prior active subs
        prev_res = await db.execute(
            select(Subscription).where(Subscription.user_id == payment.user_id, Subscription.status == "active")
        )
        for prev in prev_res.scalars().all():
            prev.status = "expired"

        db.add(
            Subscription(
                user_id=payment.user_id,
                plan_id=payment.plan_id,
                provider="paystack",
                provider_customer_code=customer_code,
                billing_cycle=cycle,
                status="active",
                current_period_start=now,
                current_period_end=now + timedelta(days=days),
            )
        )
        if plan and plan.monthly_credits > 0:
            await grant_credits(
                db,
                owner_id=payment.user_id,
                amount=plan.monthly_credits,
                tx_type="grant",
                idempotency_key=f"payment:{payment.reference}",
                reason=f"Subscription activated: {plan.name} ({cycle})",
                reference_type="payment",
                reference_id=payment.id,
            )
    elif payment.purpose == "credit_topup" and payment.credits_purchased:
        await grant_credits(
            db,
            owner_id=payment.user_id,
            amount=payment.credits_purchased,
            tx_type="topup",
            idempotency_key=f"payment:{payment.reference}",
            reason=f"One-time credit purchase ({payment.credits_purchased} credits)",
            reference_type="payment",
            reference_id=payment.id,
        )

    db.add(
        Notification(
            user_id=payment.user_id,
            event_type="subscription_renewed" if payment.purpose == "subscription" else "payment_succeeded",
            title="Payment Verified",
            body=f"Payment {payment.reference} verified and credits applied.",
            metadata_jsonb={"reference": payment.reference},
        )
    )
    await db.commit()


@router.get("/payments/verify/{reference}")
async def verify_payment_server_side(
    reference: str,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
    provider: PaystackProvider = Depends(get_payment_provider),
) -> dict:
    res = await db.execute(
        select(Payment).where(Payment.reference == reference, Payment.user_id == auth.user_id)
    )
    payment = res.scalar_one_or_none()
    if not payment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Payment record not found")

    if payment.status == "success":
        return {"reference": payment.reference, "status": "success", "verified": True}

    verify_res = await provider.verify_transaction(reference)
    if (
        verify_res.status != "success"
        or verify_res.amount_minor < payment.amount_minor
        or verify_res.currency.upper() != payment.currency.upper()
    ):
        payment.status = "failed"
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment verification failed or amount mismatch",
        )

    await _fulfill_verified_payment(db, payment, customer_code=verify_res.customer_code)
    return {"reference": payment.reference, "status": "success", "verified": True}


@router.post("/webhooks/paystack")
async def paystack_webhook(request: Request, db: AsyncSession = Depends(get_db)) -> dict:
    raw_body = await request.body()
    signature = request.headers.get("x-paystack-signature")
    settings = get_settings()
    secret = settings.paystack_webhook_secret or settings.paystack_secret_key

    if not verify_paystack_signature(raw_body, signature, secret):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Paystack signature")

    payload = await request.json()
    event_type = str(payload.get("event", "unknown"))
    data = payload.get("data") or {}
    event_id = f"{event_type}:{data.get('id') or data.get('reference') or uuid.uuid4()}"

    existing = await db.execute(select(PaymentWebhook).where(PaymentWebhook.event_id == event_id))
    if existing.scalar_one_or_none():
        return {"status": "duplicate_ignored"}

    hook = PaymentWebhook(
        provider="paystack",
        event_id=event_id,
        event_type=event_type,
        signature_valid=True,
        payload_jsonb=payload,
        processing_status="processing",
    )
    db.add(hook)
    await db.flush()

    reference = data.get("reference")
    if event_type == "charge.success" and reference:
        p_res = await db.execute(select(Payment).where(Payment.reference == reference))
        payment = p_res.scalar_one_or_none()
        if payment and int(data.get("amount", 0)) >= payment.amount_minor:
            await _fulfill_verified_payment(db, payment)
    elif event_type == "invoice.payment_failed" and reference:
        p_res = await db.execute(select(Payment).where(Payment.reference == reference))
        payment = p_res.scalar_one_or_none()
        if payment:
            payment.status = "failed"
            db.add(
                Notification(
                    user_id=payment.user_id,
                    event_type="payment_failed",
                    title="Payment Failed",
                    body=f"Payment {reference} failed. Please update your billing method.",
                )
            )
    elif event_type == "refund.processed" and reference:
        p_res = await db.execute(select(Payment).where(Payment.reference == reference))
        payment = p_res.scalar_one_or_none()
        if payment:
            payment.status = "refunded"

    hook.processing_status = "processed"
    hook.processed_at = datetime.now(UTC)
    await db.commit()
    return {"status": "processed", "event_id": event_id}


@router.get("/payments/history")
async def list_payment_history(
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    res = await db.execute(
        select(Payment).where(Payment.user_id == auth.user_id).order_by(Payment.created_at.desc()).limit(50)
    )
    return [
        {
            "id": str(p.id),
            "reference": p.reference,
            "amount_minor": p.amount_minor,
            "currency": p.currency,
            "purpose": p.purpose,
            "status": p.status,
            "credits_purchased": p.credits_purchased,
            "verified_at": p.verified_at.isoformat() if p.verified_at else None,
            "created_at": p.created_at.isoformat(),
        }
        for p in res.scalars().all()
    ]
