"""Video upload, authorized URL import, local dev storage, and deletion endpoints."""

import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import AuthContext, get_current_auth
from app.models.billing import PricingPlan, Subscription
from app.models.media import Project, StorageRecord, Video, VideoMetadata
from app.services.ingestion import (
    classify_import_url,
    probe_media_file,
    validate_media_magic_bytes,
    validate_video_filename_and_size,
)
from app.services.storage import StorageService

router = APIRouter(tags=["ingestion"])


class UploadInitRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=512)
    content_type: str = "video/mp4"
    size_bytes: int = Field(gt=0)
    rights_attested: bool


class UploadCompleteRequest(BaseModel):
    checksum_sha256: str | None = None


class ImportUrlRequest(BaseModel):
    url: str = Field(min_length=8, max_length=2048)
    rights_attested: bool


async def _get_user_plan_limits(db: AsyncSession, user_id: uuid.UUID) -> tuple[int, int]:
    res = await db.execute(
        select(PricingPlan)
        .join(Subscription, Subscription.plan_id == PricingPlan.id)
        .where(Subscription.user_id == user_id, Subscription.status == "active")
        .order_by(Subscription.created_at.desc())
    )
    plan = res.scalar_one_or_none()
    if plan:
        return plan.max_upload_mb, plan.max_duration_sec
    return 500, 600


@router.post("/projects/{project_id}/uploads/init", status_code=status.HTTP_201_CREATED)
async def init_video_upload(
    project_id: uuid.UUID,
    body: UploadInitRequest,
    request: Request,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if not body.rights_attested:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You must confirm ownership or permission to process this video.",
        )

    proj_res = await db.execute(
        select(Project).where(
            Project.id == project_id, Project.owner_id == auth.user_id, Project.deleted_at.is_(None)
        )
    )
    project = proj_res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    max_mb, max_dur = await _get_user_plan_limits(db, auth.user_id)
    try:
        ext = validate_video_filename_and_size(body.filename, body.size_bytes, max_mb)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    video_id = uuid.uuid4()
    object_key = f"originals/{auth.user_id}/{project_id}/{video_id}{ext}"
    storage = StorageService()
    upload_url = storage.create_presigned_put_url(object_key, body.content_type)

    now = datetime.now(UTC)
    video = Video(
        id=video_id,
        project_id=project_id,
        owner_id=auth.user_id,
        source_type="upload",
        original_filename=Path(body.filename).name[:512],
        rights_attested=True,
        rights_attested_at=now,
        rights_ip=request.client.host if request.client else None,
        status="pending_upload",
        original_storage_key=object_key,
    )
    db.add(video)
    db.add(
        StorageRecord(
            owner_id=auth.user_id,
            video_id=video_id,
            bucket=get_settings().r2_bucket_name,
            object_key=object_key,
            kind="original",
            size_bytes=body.size_bytes,
            expires_at=now + timedelta(days=30),
        )
    )
    project.status = "uploading"
    await db.commit()

    return {
        "video_id": str(video_id),
        "object_key": object_key,
        "upload_url": upload_url,
        "max_duration_sec": max_dur,
        "storage_mode": "r2" if storage.use_r2 else "local",
    }


@router.put("/storage/local/{object_key:path}")
async def upload_local_object(
    object_key: str,
    request: Request,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Dev/test local storage upload target when Cloudflare R2 keys are absent."""
    storage = StorageService()
    if storage.use_r2:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Direct R2 presigned URL required")

    res = await db.execute(
        select(StorageRecord).where(
            StorageRecord.object_key == object_key,
            StorageRecord.owner_id == auth.user_id,
            StorageRecord.deleted_at.is_(None),
        )
    )
    record = res.scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Storage record not found")

    raw_bytes = await request.body()
    if not validate_media_magic_bytes(raw_bytes[:64]):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid media container signature; file rejected.",
        )

    sha = storage.write_local_bytes(object_key, raw_bytes)
    record.size_bytes = len(raw_bytes)
    record.checksum_sha256 = sha
    await db.commit()
    return {"status": "uploaded", "size_bytes": len(raw_bytes), "checksum_sha256": sha}


@router.get("/storage/local/{object_key:path}")
async def download_local_object(
    object_key: str,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> Response:
    storage = StorageService()
    if storage.use_r2:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Use presigned R2 URL")

    res = await db.execute(
        select(StorageRecord).where(
            StorageRecord.object_key == object_key,
            StorageRecord.owner_id == auth.user_id,
            StorageRecord.deleted_at.is_(None),
        )
    )
    if not res.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found")

    path = storage.local_path_for(object_key)
    if not path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File missing on disk")
    return FileResponse(path)


@router.post("/videos/{video_id}/uploads/complete")
async def complete_video_upload(
    video_id: uuid.UUID,
    body: UploadCompleteRequest,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    res = await db.execute(
        select(Video).where(Video.id == video_id, Video.owner_id == auth.user_id)
    )
    video = res.scalar_one_or_none()
    if not video:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    video.status = "uploaded"
    storage = StorageService()
    probe_status = "pending_probe"
    meta_dict: dict = {}

    if not storage.use_r2 and video.original_storage_key:
        local_file = storage.local_path_for(video.original_storage_key)
        if local_file.exists():
            try:
                meta_dict = probe_media_file(local_file)
                probe_status = "ready"
            except RuntimeError:
                probe_status = "uploaded_no_ffprobe"

    if meta_dict:
        video.status = "ready"
        db.add(VideoMetadata(video_id=video.id, **meta_dict))
    else:
        video.status = "uploaded"

    await db.commit()
    return {"video_id": str(video.id), "status": video.status, "probe": probe_status, "metadata": meta_dict}


@router.post("/projects/{project_id}/import-url")
async def import_video_url(
    project_id: uuid.UUID,
    body: ImportUrlRequest,
    request: Request,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if not body.rights_attested:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Rights attestation is required before importing media.",
        )
    proj_res = await db.execute(
        select(Project).where(
            Project.id == project_id, Project.owner_id == auth.user_id, Project.deleted_at.is_(None)
        )
    )
    if not proj_res.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    try:
        classification = classify_import_url(body.url)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if not classification.importable:
        return {
            "accepted": False,
            "category": classification.category,
            "provider": classification.provider,
            "reason": classification.reason,
        }

    now = datetime.now(UTC)
    video = Video(
        project_id=project_id,
        owner_id=auth.user_id,
        source_type=classification.provider,
        source_url=body.url.strip(),
        original_filename=Path(body.url.split("?")[0]).name or "imported-media.mp4",
        rights_attested=True,
        rights_attested_at=now,
        rights_ip=request.client.host if request.client else None,
        status="queued_import",
    )
    db.add(video)
    await db.commit()
    await db.refresh(video)
    return {
        "accepted": True,
        "video_id": str(video.id),
        "category": classification.category,
        "provider": classification.provider,
        "reason": classification.reason,
    }


@router.get("/videos/{video_id}")
async def get_video(
    video_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    res = await db.execute(select(Video).where(Video.id == video_id, Video.owner_id == auth.user_id))
    video = res.scalar_one_or_none()
    if not video or video.status == "deleted":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    meta_res = await db.execute(select(VideoMetadata).where(VideoMetadata.video_id == video.id))
    meta = meta_res.scalar_one_or_none()
    return {
        "id": str(video.id),
        "project_id": str(video.project_id),
        "source_type": video.source_type,
        "original_filename": video.original_filename,
        "status": video.status,
        "rights_attested": video.rights_attested,
        "metadata": {
            "duration_sec": float(meta.duration_sec) if meta else 0.0,
            "width": meta.width if meta else 0,
            "height": meta.height if meta else 0,
            "fps": float(meta.fps) if meta else 0.0,
            "video_codec": meta.video_codec if meta else "",
            "audio_codec": meta.audio_codec if meta else "",
        },
    }


@router.delete("/videos/{video_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_video_and_files(
    video_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(select(Video).where(Video.id == video_id, Video.owner_id == auth.user_id))
    video = res.scalar_one_or_none()
    if not video:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    storage = StorageService()
    rec_res = await db.execute(
        select(StorageRecord).where(StorageRecord.video_id == video.id, StorageRecord.deleted_at.is_(None))
    )
    now = datetime.now(UTC)
    for rec in rec_res.scalars().all():
        storage.delete_object(rec.object_key)
        rec.deleted_at = now
    video.status = "deleted"
    await db.commit()
