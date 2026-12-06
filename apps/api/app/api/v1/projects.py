"""Project CRUD, folders, duplication, search, and filtering endpoints."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import AuthContext, get_current_auth
from app.models.media import Project
from app.services.provisioning import ensure_user_provisioned

router = APIRouter(prefix="/projects", tags=["projects"])


class ProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=240)
    description: str = ""
    folder_name: str = Field(default="General", max_length=120)


class ProjectUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=240)
    description: str | None = None
    folder_name: str | None = Field(default=None, max_length=120)
    status: str | None = None


class ProjectOut(BaseModel):
    id: str
    title: str
    description: str
    folder_name: str
    status: str
    created_at: datetime
    updated_at: datetime


def _to_out(p: Project) -> ProjectOut:
    return ProjectOut(
        id=str(p.id),
        title=p.title,
        description=p.description,
        folder_name=p.folder_name,
        status=p.status,
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


@router.get("", response_model=list[ProjectOut])
async def list_projects(
    q: str | None = Query(default=None),
    folder: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> list[ProjectOut]:
    stmt = (
        select(Project)
        .where(Project.owner_id == auth.user_id, Project.deleted_at.is_(None))
        .order_by(Project.updated_at.desc())
    )
    if folder:
        stmt = stmt.where(Project.folder_name == folder)
    if status_filter:
        stmt = stmt.where(Project.status == status_filter)
    if q:
        stmt = stmt.where(Project.title.ilike(f"%{q.strip()}%"))

    res = await db.execute(stmt)
    return [_to_out(p) for p in res.scalars().all()]


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
async def create_project(
    body: ProjectCreate,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> ProjectOut:
    await ensure_user_provisioned(
        db,
        user_id=auth.user_id,
        email=auth.email or f"{auth.user_id}@user.local",
        role=auth.role,
    )
    project = Project(
        owner_id=auth.user_id,
        title=body.title.strip(),
        description=body.description.strip(),
        folder_name=body.folder_name.strip() or "General",
        status="draft",
    )
    db.add(project)
    await db.commit()
    await db.refresh(project)
    return _to_out(project)


@router.get("/{project_id}", response_model=ProjectOut)
async def get_project(
    project_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> ProjectOut:
    res = await db.execute(
        select(Project).where(
            Project.id == project_id,
            Project.owner_id == auth.user_id,
            Project.deleted_at.is_(None),
        )
    )
    project = res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    return _to_out(project)


@router.patch("/{project_id}", response_model=ProjectOut)
async def update_project(
    project_id: uuid.UUID,
    body: ProjectUpdate,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> ProjectOut:
    res = await db.execute(
        select(Project).where(
            Project.id == project_id,
            Project.owner_id == auth.user_id,
            Project.deleted_at.is_(None),
        )
    )
    project = res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    if body.title is not None:
        project.title = body.title.strip()
    if body.description is not None:
        project.description = body.description.strip()
    if body.folder_name is not None:
        project.folder_name = body.folder_name.strip() or "General"
    if body.status is not None and body.status in {"draft", "ready", "archived"}:
        project.status = body.status

    await db.commit()
    await db.refresh(project)
    return _to_out(project)


@router.post("/{project_id}/duplicate", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
async def duplicate_project(
    project_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> ProjectOut:
    res = await db.execute(
        select(Project).where(
            Project.id == project_id,
            Project.owner_id == auth.user_id,
            Project.deleted_at.is_(None),
        )
    )
    src = res.scalar_one_or_none()
    if not src:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    copy = Project(
        owner_id=auth.user_id,
        title=f"{src.title[:220]} (Copy)",
        description=src.description,
        folder_name=src.folder_name,
        status="draft",
    )
    db.add(copy)
    await db.commit()
    await db.refresh(copy)
    return _to_out(copy)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(
    project_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(
        select(Project).where(
            Project.id == project_id,
            Project.owner_id == auth.user_id,
            Project.deleted_at.is_(None),
        )
    )
    project = res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    project.deleted_at = datetime.now(UTC)
    project.status = "archived"
    await db.commit()
