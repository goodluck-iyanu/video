"""Atomic credit ledger service with idempotency and overdraft protection."""

import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.billing import CreditBalance, CreditTransaction


async def ensure_credit_balance(db: AsyncSession, owner_id: uuid.UUID) -> CreditBalance:
    res = await db.execute(select(CreditBalance).where(CreditBalance.owner_id == owner_id))
    balance = res.scalar_one_or_none()
    if balance is None:
        balance = CreditBalance(owner_id=owner_id, available_credits=0, reserved_credits=0)
        db.add(balance)
        await db.flush()
    return balance


async def grant_credits(
    db: AsyncSession,
    *,
    owner_id: uuid.UUID,
    amount: int,
    tx_type: str,
    idempotency_key: str,
    reason: str,
    reference_type: str | None = None,
    reference_id: uuid.UUID | None = None,
    actor_id: uuid.UUID | None = None,
) -> CreditBalance:
    if amount <= 0:
        raise ValueError("Credit grant amount must be positive")

    existing = await db.execute(
        select(CreditTransaction).where(CreditTransaction.idempotency_key == idempotency_key)
    )
    if existing.scalar_one_or_none():
        return await ensure_credit_balance(db, owner_id)

    res = await db.execute(
        select(CreditBalance).where(CreditBalance.owner_id == owner_id).with_for_update()
    )
    balance = res.scalar_one_or_none()
    if balance is None:
        balance = CreditBalance(owner_id=owner_id, available_credits=0, reserved_credits=0)
        db.add(balance)
        await db.flush()

    balance.available_credits += amount
    db.add(
        CreditTransaction(
            owner_id=owner_id,
            delta=amount,
            balance_after=balance.available_credits,
            tx_type=tx_type,
            idempotency_key=idempotency_key,
            reference_type=reference_type,
            reference_id=reference_id,
            reason=reason,
            actor_id=actor_id,
        )
    )
    await db.flush()
    return balance


async def reserve_credits(
    db: AsyncSession,
    *,
    owner_id: uuid.UUID,
    amount: int,
    idempotency_key: str,
    reason: str,
    reference_type: str,
    reference_id: uuid.UUID,
) -> CreditBalance:
    if amount <= 0:
        raise ValueError("Reserve amount must be positive")

    existing = await db.execute(
        select(CreditTransaction).where(CreditTransaction.idempotency_key == idempotency_key)
    )
    if existing.scalar_one_or_none():
        return await ensure_credit_balance(db, owner_id)

    res = await db.execute(
        select(CreditBalance).where(CreditBalance.owner_id == owner_id).with_for_update()
    )
    balance = res.scalar_one_or_none()
    if balance is None or balance.available_credits < amount:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Insufficient credits for this operation",
        )

    balance.available_credits -= amount
    balance.reserved_credits += amount
    db.add(
        CreditTransaction(
            owner_id=owner_id,
            delta=-amount,
            balance_after=balance.available_credits,
            tx_type="reserve",
            idempotency_key=idempotency_key,
            reference_type=reference_type,
            reference_id=reference_id,
            reason=reason,
        )
    )
    await db.flush()
    return balance


async def commit_reserved_credits(
    db: AsyncSession,
    *,
    owner_id: uuid.UUID,
    amount: int,
    idempotency_key: str,
    reason: str,
    reference_type: str,
    reference_id: uuid.UUID,
) -> CreditBalance:
    existing = await db.execute(
        select(CreditTransaction).where(CreditTransaction.idempotency_key == idempotency_key)
    )
    if existing.scalar_one_or_none():
        return await ensure_credit_balance(db, owner_id)

    res = await db.execute(
        select(CreditBalance).where(CreditBalance.owner_id == owner_id).with_for_update()
    )
    balance = res.scalar_one_or_none()
    if balance is None or balance.reserved_credits < amount:
        raise ValueError("Reserved credit balance underflow")

    balance.reserved_credits -= amount
    db.add(
        CreditTransaction(
            owner_id=owner_id,
            delta=0,
            balance_after=balance.available_credits,
            tx_type="commit",
            idempotency_key=idempotency_key,
            reference_type=reference_type,
            reference_id=reference_id,
            reason=reason,
        )
    )
    await db.flush()
    return balance


async def release_reserved_credits(
    db: AsyncSession,
    *,
    owner_id: uuid.UUID,
    amount: int,
    idempotency_key: str,
    reason: str,
    reference_type: str,
    reference_id: uuid.UUID,
) -> CreditBalance:
    existing = await db.execute(
        select(CreditTransaction).where(CreditTransaction.idempotency_key == idempotency_key)
    )
    if existing.scalar_one_or_none():
        return await ensure_credit_balance(db, owner_id)

    res = await db.execute(
        select(CreditBalance).where(CreditBalance.owner_id == owner_id).with_for_update()
    )
    balance = res.scalar_one_or_none()
    if balance is None or balance.reserved_credits < amount:
        return await ensure_credit_balance(db, owner_id)

    balance.reserved_credits -= amount
    balance.available_credits += amount
    db.add(
        CreditTransaction(
            owner_id=owner_id,
            delta=amount,
            balance_after=balance.available_credits,
            tx_type="release",
            idempotency_key=idempotency_key,
            reference_type=reference_type,
            reference_id=reference_id,
            reason=reason,
        )
    )
    await db.flush()
    return balance
