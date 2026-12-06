"""Studio editing, Brand Kits, Rendering Jobs (with SSE), Exports, and Storage Usage endpoints."""

import asyncio
import json
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import AuthContext, get_current_auth
from app.models.ai import Transcript, TranscriptSegment
from app.models.billing import PricingPlan, Subscription
from app.models.editing import BrandKit, Clip, EditingInstruction, ExportedFile, RenderingJob
from app.models.media import Project, StorageRecord, Video, VideoMetadata
from app.models.ops import Notification
from app.services.credits import commit_reserved_credits, release_reserved_credits, reserve_credits
from app.services.reframing import smooth_crop_trajectory
from app.services.rendering import build_ffmpeg_render_command, execute_ffmpeg
from app.services.storage import StorageService
from app.services.styles import EDITING_STYLES, EXPORT_PLATFORM_PRESETS
from app.services.subtitles import SUBTITLE_PRESETS, build_ass_subtitles, write_ass_file

router = APIRouter(tags=["studio"])


class ClipCreateRequest(BaseModel):
    video_id: uuid.UUID
    candidate_id: uuid.UUID | None = None
    title: str = Field(min_length=1, max_length=240)
    start_ms: int = Field(ge=0)
    end_ms: int = Field(gt=0)
    aspect_ratio: str = Field(default="9:16", pattern="^(9:16|16:9|1:1)$")
    editing_style: str = Field(default="clean_professional")


class ClipPatchRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=240)
    start_ms: int | None = Field(default=None, ge=0)
    end_ms: int | None = Field(default=None, gt=0)
    aspect_ratio: str | None = Field(default=None, pattern="^(9:16|16:9|1:1)$")
    editing_style: str | None = None
    crop_mode: str | None = Field(default=None, pattern="^(auto|manual)$")
    crop_keyframes: list[dict] | None = None
    subtitle_style: dict | None = None
    audio_settings: dict | None = None
    brand_kit_id: uuid.UUID | None = None


class RenderTriggerRequest(BaseModel):
    resolution: str = Field(default="1080p", pattern="^(720p|1080p|4k)$")
    codec: str = Field(default="h264", pattern="^(h264|h265)$")
    export_preset: str = Field(default="tiktok")


class BrandKitCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    font_family: str = Field(default="DejaVu Sans", max_length=120)
    colors: dict = Field(default_factory=lambda: {"primary": "#FFFFFF", "accent": "#3B82F6"})
    subtitle_preset: dict = Field(default_factory=dict)
    default_export: dict = Field(default_factory=lambda: {"resolution": "1080p", "aspect_ratio": "9:16"})


@router.get("/studio/presets")
async def get_studio_presets() -> dict:
    return {
        "editing_styles": EDITING_STYLES,
        "subtitle_presets": SUBTITLE_PRESETS,
        "platform_presets": EXPORT_PLATFORM_PRESETS,
    }


@router.get("/projects/{project_id}/clips")
async def list_project_clips(
    project_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    res = await db.execute(
        select(Clip)
        .where(Clip.project_id == project_id, Clip.owner_id == auth.user_id)
        .order_by(Clip.created_at.desc())
    )
    return [
        {
            "id": str(c.id),
            "project_id": str(c.project_id),
            "video_id": str(c.video_id),
            "title": c.title,
            "start_ms": c.start_ms,
            "end_ms": c.end_ms,
            "aspect_ratio": c.aspect_ratio,
            "editing_style": c.editing_style,
            "status": c.status,
        }
        for c in res.scalars().all()
    ]


@router.post("/projects/{project_id}/clips", status_code=status.HTTP_201_CREATED)
async def create_clip(
    project_id: uuid.UUID,
    body: ClipCreateRequest,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if body.end_ms <= body.start_ms:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="end_ms must exceed start_ms")

    proj = await db.execute(
        select(Project).where(
            Project.id == project_id, Project.owner_id == auth.user_id, Project.deleted_at.is_(None)
        )
    )
    if not proj.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    vid = await db.execute(
        select(Video).where(
            Video.id == body.video_id, Video.project_id == project_id, Video.owner_id == auth.user_id
        )
    )
    if not vid.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    clip = Clip(
        project_id=project_id,
        video_id=body.video_id,
        candidate_id=body.candidate_id,
        owner_id=auth.user_id,
        title=body.title.strip(),
        start_ms=body.start_ms,
        end_ms=body.end_ms,
        aspect_ratio=body.aspect_ratio,
        editing_style=body.editing_style,
        status="draft",
    )
    db.add(clip)
    await db.flush()
    db.add(
        EditingInstruction(
            clip_id=clip.id,
            version=1,
            crop_mode="auto",
            subtitle_style_jsonb={"preset": "bold_creator"},
            audio_settings_jsonb={"noise_reduction": True, "normalize_audio": True, "remove_silence": False},
        )
    )
    await db.commit()
    return {"id": str(clip.id), "title": clip.title, "status": clip.status}


@router.get("/clips/{clip_id}")
async def get_clip_detail(
    clip_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    res = await db.execute(select(Clip).where(Clip.id == clip_id, Clip.owner_id == auth.user_id))
    clip = res.scalar_one_or_none()
    if not clip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Clip not found")

    inst_res = await db.execute(
        select(EditingInstruction)
        .where(EditingInstruction.clip_id == clip.id)
        .order_by(EditingInstruction.version.desc())
    )
    inst = inst_res.scalar_one_or_none()
    return {
        "id": str(clip.id),
        "project_id": str(clip.project_id),
        "video_id": str(clip.video_id),
        "title": clip.title,
        "start_ms": clip.start_ms,
        "end_ms": clip.end_ms,
        "aspect_ratio": clip.aspect_ratio,
        "editing_style": clip.editing_style,
        "status": clip.status,
        "instructions": {
            "crop_mode": inst.crop_mode if inst else "auto",
            "crop_keyframes": inst.crop_keyframes_jsonb if inst else [],
            "subtitle_style": inst.subtitle_style_jsonb if inst else {"preset": "bold_creator"},
            "audio_settings": inst.audio_settings_jsonb if inst else {},
            "brand_kit_id": str(inst.brand_kit_id) if inst and inst.brand_kit_id else None,
        },
    }


@router.patch("/clips/{clip_id}")
async def update_clip_autosave(
    clip_id: uuid.UUID,
    body: ClipPatchRequest,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    res = await db.execute(select(Clip).where(Clip.id == clip_id, Clip.owner_id == auth.user_id))
    clip = res.scalar_one_or_none()
    if not clip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Clip not found")

    new_start = body.start_ms if body.start_ms is not None else clip.start_ms
    new_end = body.end_ms if body.end_ms is not None else clip.end_ms
    if new_end <= new_start:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="end_ms must exceed start_ms")

    if body.title is not None:
        clip.title = body.title.strip()
    clip.start_ms = new_start
    clip.end_ms = new_end
    if body.aspect_ratio is not None:
        clip.aspect_ratio = body.aspect_ratio
    if body.editing_style is not None:
        clip.editing_style = body.editing_style

    inst_res = await db.execute(
        select(EditingInstruction)
        .where(EditingInstruction.clip_id == clip.id)
        .order_by(EditingInstruction.version.desc())
    )
    inst = inst_res.scalar_one_or_none()
    if inst is None:
        inst = EditingInstruction(clip_id=clip.id, version=1)
        db.add(inst)

    if body.crop_mode is not None:
        inst.crop_mode = body.crop_mode
    if body.crop_keyframes is not None:
        inst.crop_keyframes_jsonb = body.crop_keyframes
    if body.subtitle_style is not None:
        inst.subtitle_style_jsonb = body.subtitle_style
    if body.audio_settings is not None:
        inst.audio_settings_jsonb = body.audio_settings
    if body.brand_kit_id is not None:
        inst.brand_kit_id = body.brand_kit_id

    await db.commit()
    return {"id": str(clip.id), "status": "saved"}


@router.post("/clips/{clip_id}/render", status_code=status.HTTP_202_ACCEPTED)
async def render_clip(
    clip_id: uuid.UUID,
    body: RenderTriggerRequest,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    res = await db.execute(select(Clip).where(Clip.id == clip_id, Clip.owner_id == auth.user_id))
    clip = res.scalar_one_or_none()
    if not clip:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Clip not found")

    sub_res = await db.execute(
        select(PricingPlan)
        .join(Subscription, Subscription.plan_id == PricingPlan.id)
        .where(Subscription.user_id == auth.user_id, Subscription.status == "active")
        .order_by(Subscription.created_at.desc())
    )
    plan = sub_res.scalar_one_or_none()
    watermarked = plan.watermark_required if plan else True
    credit_cost = 2 if body.resolution == "4k" else 1

    job = RenderingJob(
        clip_id=clip.id,
        owner_id=auth.user_id,
        job_type="export",
        status="queued",
        progress_pct=0,
        export_preset=body.export_preset,
    )
    db.add(job)
    await db.flush()

    await reserve_credits(
        db,
        owner_id=auth.user_id,
        amount=credit_cost,
        idempotency_key=f"reserve:render:{job.id}",
        reason=f"Render export ({body.resolution} {body.codec})",
        reference_type="rendering_job",
        reference_id=job.id,
    )

    # Prepare deterministic ASS subtitles & FFmpeg command plan
    vid = await db.get(Video, clip.video_id)
    meta = await db.get(VideoMetadata, clip.video_id)
    src_w = meta.width if meta and meta.width > 0 else 1920
    src_h = meta.height if meta and meta.height > 0 else 1080
    crop_windows = smooth_crop_trajectory([None], src_w=src_w, src_h=src_h, target_aspect_ratio=clip.aspect_ratio)

    t_res = await db.execute(
        select(Transcript).where(Transcript.video_id == clip.video_id).order_by(Transcript.created_at.desc())
    )
    transcript = t_res.scalar_one_or_none()
    seg_dicts: list[dict] = []
    if transcript:
        s_res = await db.execute(
            select(TranscriptSegment)
            .where(TranscriptSegment.transcript_id == transcript.id)
            .order_by(TranscriptSegment.segment_index.asc())
        )
        seg_dicts = [
            {
                "start_ms": s.start_ms,
                "end_ms": s.end_ms,
                "text": s.text,
                "words": s.words_jsonb,
            }
            for s in s_res.scalars().all()
        ]

    inst_res = await db.execute(
        select(EditingInstruction)
        .where(EditingInstruction.clip_id == clip.id)
        .order_by(EditingInstruction.version.desc())
    )
    inst = inst_res.scalar_one_or_none()
    sub_style = inst.subtitle_style_jsonb if inst else {"preset": "bold_creator"}
    audio_cfg = inst.audio_settings_jsonb if inst else {}

    scratch_dir = Path(get_settings().media_scratch_dir) / "renders" / str(job.id)
    ass_path = write_ass_file(
        build_ass_subtitles(
            seg_dicts,
            clip_start_ms=clip.start_ms,
            clip_end_ms=clip.end_ms,
            style_overrides=sub_style,
        ),
        scratch_dir / "captions.ass",
    )

    storage = StorageService()
    export_key = f"exports/{auth.user_id}/{clip.project_id}/{job.id}.mp4"
    local_in = (
        storage.local_path_for(vid.original_storage_key)
        if (vid and vid.original_storage_key and not storage.use_r2)
        else scratch_dir / "input.mp4"
    )
    local_out = scratch_dir / "output.mp4"

    cmd = build_ffmpeg_render_command(
        input_video=local_in,
        output_video=local_out,
        start_sec=clip.start_ms / 1000.0,
        duration_sec=(clip.end_ms - clip.start_ms) / 1000.0,
        crop=crop_windows[0],
        resolution=body.resolution,
        aspect_ratio=clip.aspect_ratio,
        codec=body.codec,
        editing_style=clip.editing_style,
        ass_subtitle_path=ass_path,
        noise_reduction=bool(audio_cfg.get("noise_reduction", True)),
        normalize_audio=bool(audio_cfg.get("normalize_audio", True)),
        watermarked=watermarked,
    )

    job.cost_metrics_jsonb = {"ffmpeg_cmd_len": len(cmd), "credit_cost": credit_cost}
    if not storage.use_r2 and local_in.exists():
        try:
            job.status = "running"
            job.started_at = datetime.now(UTC)
            execute_ffmpeg(cmd, timeout_sec=300)
            storage.put_file(export_key, local_out, content_type="video/mp4")
            size_bytes = local_out.stat().st_size
            export_row = ExportedFile(
                rendering_job_id=job.id,
                clip_id=clip.id,
                owner_id=auth.user_id,
                storage_key=export_key,
                format="mp4",
                codec=body.codec,
                resolution=body.resolution,
                aspect_ratio=clip.aspect_ratio,
                size_bytes=size_bytes,
                duration_ms=clip.end_ms - clip.start_ms,
                watermarked=watermarked,
                expires_at=datetime.now(UTC) + timedelta(days=30),
            )
            db.add(export_row)
            db.add(
                StorageRecord(
                    owner_id=auth.user_id,
                    video_id=clip.video_id,
                    bucket=get_settings().r2_bucket_name,
                    object_key=export_key,
                    kind="export",
                    size_bytes=size_bytes,
                    expires_at=datetime.now(UTC) + timedelta(days=30),
                )
            )
            job.status = "completed"
            job.progress_pct = 100
            job.completed_at = datetime.now(UTC)
            clip.status = "rendered"
            await commit_reserved_credits(
                db,
                owner_id=auth.user_id,
                amount=credit_cost,
                idempotency_key=f"commit:render:{job.id}",
                reason="Rendered clip export",
                reference_type="rendering_job",
                reference_id=job.id,
            )
            db.add(
                Notification(
                    user_id=auth.user_id,
                    event_type="rendering_completed",
                    title="Clip Render Ready",
                    body=f"Your clip '{clip.title}' finished rendering ({body.resolution}).",
                    metadata_jsonb={"clip_id": str(clip.id), "job_id": str(job.id)},
                )
            )
        except RuntimeError as exc:
            # e.g. ffmpeg binary missing on host Windows; leave queued if no ffmpeg binary, else fail & refund
            if "FFmpeg binary not found" in str(exc):
                job.status = "queued"
                job.error_message = str(exc)
            else:
                job.status = "failed"
                job.error_message = str(exc)[:500]
                await release_reserved_credits(
                    db,
                    owner_id=auth.user_id,
                    amount=credit_cost,
                    idempotency_key=f"release:render:{job.id}",
                    reason="Released reserved credits on render error",
                    reference_type="rendering_job",
                    reference_id=job.id,
                )

    await db.commit()
    return {
        "job_id": str(job.id),
        "status": job.status,
        "progress_pct": job.progress_pct,
        "watermarked": watermarked,
    }


@router.get("/jobs/{job_id}")
async def get_render_job(
    job_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    res = await db.execute(
        select(RenderingJob).where(RenderingJob.id == job_id, RenderingJob.owner_id == auth.user_id)
    )
    job = res.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    return {
        "id": str(job.id),
        "clip_id": str(job.clip_id),
        "status": job.status,
        "progress_pct": job.progress_pct,
        "error_message": job.error_message,
    }


@router.get("/jobs/{job_id}/events")
async def stream_job_events(
    job_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(RenderingJob).where(RenderingJob.id == job_id, RenderingJob.owner_id == auth.user_id)
    )
    job = res.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

    async def _gen():
        payload = json.dumps(
            {"job_id": str(job.id), "status": job.status, "progress_pct": job.progress_pct}
        )
        yield f"data: {payload}\n\n"
        await asyncio.sleep(0.05)

    return StreamingResponse(_gen(), media_type="text/event-stream")


@router.post("/jobs/{job_id}/cancel")
async def cancel_render_job(
    job_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    res = await db.execute(
        select(RenderingJob).where(RenderingJob.id == job_id, RenderingJob.owner_id == auth.user_id)
    )
    job = res.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    if job.status in {"completed", "failed", "cancelled"}:
        return {"id": str(job.id), "status": job.status}

    job.status = "cancelled"
    credit_cost = int((job.cost_metrics_jsonb or {}).get("credit_cost", 1))
    await release_reserved_credits(
        db,
        owner_id=auth.user_id,
        amount=credit_cost,
        idempotency_key=f"release:render:{job.id}",
        reason="Cancelled rendering job",
        reference_type="rendering_job",
        reference_id=job.id,
    )
    await db.commit()
    return {"id": str(job.id), "status": "cancelled"}


@router.get("/exports")
async def list_exports(
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    res = await db.execute(
        select(ExportedFile)
        .where(ExportedFile.owner_id == auth.user_id)
        .order_by(ExportedFile.created_at.desc())
        .limit(100)
    )
    return [
        {
            "id": str(e.id),
            "clip_id": str(e.clip_id),
            "resolution": e.resolution,
            "aspect_ratio": e.aspect_ratio,
            "codec": e.codec,
            "size_bytes": e.size_bytes,
            "duration_ms": e.duration_ms,
            "watermarked": e.watermarked,
            "download_count": e.download_count,
            "expires_at": e.expires_at.isoformat() if e.expires_at else None,
        }
        for e in res.scalars().all()
    ]


@router.get("/exports/{export_id}/download")
async def get_export_download_url(
    export_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    res = await db.execute(
        select(ExportedFile).where(ExportedFile.id == export_id, ExportedFile.owner_id == auth.user_id)
    )
    exp = res.scalar_one_or_none()
    if not exp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Export not found")

    exp.download_count += 1
    await db.commit()
    url = StorageService().create_presigned_get_url(
        exp.storage_key, filename=f"clip_{exp.id}.mp4", expires_sec=900
    )
    return {"download_url": url, "expires_in_sec": 900, "download_count": exp.download_count}


@router.delete("/exports/{export_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_export(
    export_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(
        select(ExportedFile).where(ExportedFile.id == export_id, ExportedFile.owner_id == auth.user_id)
    )
    exp = res.scalar_one_or_none()
    if not exp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Export not found")
    StorageService().delete_object(exp.storage_key)
    await db.delete(exp)
    await db.commit()


@router.get("/brand-kits")
async def list_brand_kits(
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    res = await db.execute(
        select(BrandKit).where(BrandKit.owner_id == auth.user_id).order_by(BrandKit.created_at.desc())
    )
    return [
        {
            "id": str(b.id),
            "name": b.name,
            "font_family": b.font_family,
            "colors": b.colors_jsonb,
            "subtitle_preset": b.subtitle_preset_jsonb,
            "default_export": b.default_export_jsonb,
        }
        for b in res.scalars().all()
    ]


@router.post("/brand-kits", status_code=status.HTTP_201_CREATED)
async def create_brand_kit(
    body: BrandKitCreateRequest,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    kit = BrandKit(
        owner_id=auth.user_id,
        name=body.name.strip(),
        font_family=body.font_family.strip(),
        colors_jsonb=body.colors,
        subtitle_preset_jsonb=body.subtitle_preset,
        default_export_jsonb=body.default_export,
    )
    db.add(kit)
    await db.commit()
    await db.refresh(kit)
    return {"id": str(kit.id), "name": kit.name}


@router.delete("/brand-kits/{kit_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_brand_kit(
    kit_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(
        select(BrandKit).where(BrandKit.id == kit_id, BrandKit.owner_id == auth.user_id)
    )
    kit = res.scalar_one_or_none()
    if not kit:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand kit not found")
    await db.delete(kit)
    await db.commit()


@router.get("/storage/usage")
async def get_storage_usage(
    kind: str | None = Query(default=None),
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    stmt = select(StorageRecord).where(
        StorageRecord.owner_id == auth.user_id, StorageRecord.deleted_at.is_(None)
    )
    if kind:
        stmt = stmt.where(StorageRecord.kind == kind)
    records = (await db.execute(stmt.order_by(StorageRecord.created_at.desc()))).scalars().all()
    total_bytes = await db.scalar(
        select(func.coalesce(func.sum(StorageRecord.size_bytes), 0)).where(
            StorageRecord.owner_id == auth.user_id, StorageRecord.deleted_at.is_(None)
        )
    )
    return {
        "total_bytes": int(total_bytes or 0),
        "files": [
            {
                "id": str(r.id),
                "kind": r.kind,
                "object_key": r.object_key,
                "size_bytes": r.size_bytes,
                "expires_at": r.expires_at.isoformat() if r.expires_at else None,
            }
            for r in records
        ],
    }
