"""Notifications, customer support tickets, and copyright takedown reports."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import AuthContext, get_current_auth
from app.models.ops import Notification, SupportTicket

router = APIRouter(tags=["support"])


class TicketCreate(BaseModel):
    category: str = Field(pattern="^(billing|clip_quality|subtitle_error|copyright|bug|other)$")
    subject: str = Field(min_length=3, max_length=240)
    description: str = Field(min_length=10, max_length=4000)
    project_id: uuid.UUID | None = None
    clip_id: uuid.UUID | None = None


class CopyrightReportCreate(BaseModel):
    subject: str = Field(min_length=3, max_length=240)
    description: str = Field(min_length=15, max_length=4000)


@router.get("/notifications")
async def list_notifications(
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    res = await db.execute(
        select(Notification)
        .where(Notification.user_id == auth.user_id)
        .order_by(Notification.created_at.desc())
        .limit(50)
    )
    return [
        {
            "id": str(n.id),
            "event_type": n.event_type,
            "title": n.title,
            "body": n.body,
            "read_at": n.read_at.isoformat() if n.read_at else None,
            "created_at": n.created_at.isoformat(),
        }
        for n in res.scalars().all()
    ]


@router.post("/notifications/{notification_id}/read")
async def mark_notification_read(
    notification_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    res = await db.execute(
        select(Notification).where(
            Notification.id == notification_id, Notification.user_id == auth.user_id
        )
    )
    item = res.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    item.read_at = datetime.now(UTC)
    await db.commit()
    return {"status": "read"}


@router.get("/support/tickets")
async def list_tickets(
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    res = await db.execute(
        select(SupportTicket)
        .where(SupportTicket.user_id == auth.user_id)
        .order_by(SupportTicket.created_at.desc())
    )
    return [
        {
            "id": str(t.id),
            "category": t.category,
            "subject": t.subject,
            "status": t.status,
            "priority": t.priority,
            "created_at": t.created_at.isoformat(),
        }
        for t in res.scalars().all()
    ]


@router.post("/support/tickets", status_code=status.HTTP_201_CREATED)
async def create_ticket(
    body: TicketCreate,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    ticket = SupportTicket(
        user_id=auth.user_id,
        project_id=body.project_id,
        clip_id=body.clip_id,
        category=body.category,
        subject=body.subject.strip(),
        description=body.description.strip(),
        priority="high" if body.category == "copyright" else "normal",
    )
    db.add(ticket)
    await db.commit()
    await db.refresh(ticket)
    return {"id": str(ticket.id), "status": ticket.status}


@router.post("/copyright/report", status_code=status.HTTP_201_CREATED)
async def report_copyright_infringement(
    body: CopyrightReportCreate,
    db: AsyncSession = Depends(get_db),
) -> dict:
    ticket = SupportTicket(
        user_id=None,
        category="copyright",
        subject=body.subject.strip(),
        description=body.description.strip(),
        priority="high",
    )
    db.add(ticket)
    await db.commit()
    await db.refresh(ticket)
    return {"id": str(ticket.id), "status": "received"}
