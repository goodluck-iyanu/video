"""Video cost estimation, AI analysis trigger, transcript editing, and clip candidates API."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import AuthContext, get_current_auth
from app.models.ai import AIAnalysis, ClipCandidate, Transcript, TranscriptSegment
from app.models.billing import CreditBalance
from app.models.media import Video, VideoMetadata
from app.modules.ai.registry import get_ai_model_config
from app.services.analysis_pipeline import (
    estimate_analysis_credits,
    run_video_analysis_pipeline,
)
from app.services.credits import reserve_credits

router = APIRouter(tags=["analysis"])


class CostEstimateRequest(BaseModel):
    target_clips: int = Field(default=5, ge=1, le=25)
    resolution: str = Field(default="1080p", pattern="^(720p|1080p|4k)$")


class AnalyzeVideoRequest(BaseModel):
    target_duration_preset: str = Field(default="60s", pattern="^(15s|30s|45s|60s|90s|custom)$")
    custom_min_sec: float | None = Field(default=None, ge=5.0, le=180.0)
    custom_max_sec: float | None = Field(default=None, ge=10.0, le=300.0)
    editing_style: str = Field(default="clean_professional", max_length=64)
    target_platform: str = Field(default="tiktok", max_length=64)
    target_clips: int = Field(default=5, ge=1, le=20)


class SegmentEditRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    speaker_label: str | None = Field(default=None, max_length=64)


@router.post("/videos/{video_id}/cost-estimate")
async def get_cost_estimate(
    video_id: uuid.UUID,
    body: CostEstimateRequest,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    v_res = await db.execute(select(Video).where(Video.id == video_id, Video.owner_id == auth.user_id))
    video = v_res.scalar_one_or_none()
    if not video:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    meta_res = await db.execute(select(VideoMetadata).where(VideoMetadata.video_id == video.id))
    meta = meta_res.scalar_one_or_none()
    duration_sec = float(meta.duration_sec) if meta else 60.0

    estimated = estimate_analysis_credits(duration_sec, body.target_clips, body.resolution)
    bal_res = await db.execute(select(CreditBalance).where(CreditBalance.owner_id == auth.user_id))
    bal = bal_res.scalar_one_or_none()
    available = bal.available_credits if bal else 0

    return {
        "video_id": str(video.id),
        "duration_sec": duration_sec,
        "estimated_credits": estimated,
        "available_credits": available,
        "sufficient_credits": available >= estimated,
    }


@router.post("/videos/{video_id}/analyze", status_code=status.HTTP_202_ACCEPTED)
async def start_video_analysis(
    video_id: uuid.UUID,
    body: AnalyzeVideoRequest,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    v_res = await db.execute(select(Video).where(Video.id == video_id, Video.owner_id == auth.user_id))
    video = v_res.scalar_one_or_none()
    if not video:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    meta_res = await db.execute(select(VideoMetadata).where(VideoMetadata.video_id == video.id))
    meta = meta_res.scalar_one_or_none()
    duration_sec = float(meta.duration_sec) if meta else 60.0
    analysis_credits = max(1, int((duration_sec + 59) // 60))

    cfg = await get_ai_model_config(db)
    analysis = AIAnalysis(
        video_id=video.id,
        provider=cfg.get("primary_provider", "gemini"),
        model=cfg.get("gemini_analysis_model", get_settings().gemini_analysis_model),
        target_duration_preset=body.target_duration_preset,
        editing_style=body.editing_style,
        status="queued",
    )
    db.add(analysis)
    await db.flush()

    await reserve_credits(
        db,
        owner_id=auth.user_id,
        amount=analysis_credits,
        idempotency_key=f"reserve:analysis:{analysis.id}",
        reason="Reserve credits for AI video analysis",
        reference_type="ai_analysis",
        reference_id=analysis.id,
    )
    await db.commit()

    # In production, worker picks up queued analysis via Redis/Dramatiq;
    # if GEMINI_API_KEY is not configured locally, status stays queued until worker runs.
    settings = get_settings()
    if settings.gemini_api_key and settings.app_env != "test":
        await run_video_analysis_pipeline(
            db,
            analysis=analysis,
            video=video,
            credits_reserved=analysis_credits,
            target_platform=body.target_platform,
            custom_min_sec=body.custom_min_sec,
            custom_max_sec=body.custom_max_sec,
        )

    return {
        "analysis_id": str(analysis.id),
        "status": analysis.status,
        "credits_reserved": analysis_credits,
        "model": analysis.model,
    }


@router.get("/videos/{video_id}/transcript")
async def get_video_transcript(
    video_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    v_res = await db.execute(select(Video).where(Video.id == video_id, Video.owner_id == auth.user_id))
    if not v_res.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    t_res = await db.execute(
        select(Transcript)
        .where(Transcript.video_id == video_id)
        .order_by(Transcript.created_at.desc())
    )
    transcript = t_res.scalar_one_or_none()
    if not transcript:
        return {"transcript": None, "segments": []}

    seg_res = await db.execute(
        select(TranscriptSegment)
        .where(TranscriptSegment.transcript_id == transcript.id)
        .order_by(TranscriptSegment.segment_index.asc())
    )
    return {
        "transcript": {
            "id": str(transcript.id),
            "provider": transcript.provider,
            "model": transcript.model,
            "language": transcript.language,
            "has_word_timestamps": transcript.has_word_timestamps,
        },
        "segments": [
            {
                "id": str(s.id),
                "segment_index": s.segment_index,
                "speaker_label": s.speaker_label,
                "start_ms": s.start_ms,
                "end_ms": s.end_ms,
                "text": s.text,
                "words": s.words_jsonb,
                "is_user_edited": s.is_user_edited,
            }
            for s in seg_res.scalars().all()
        ],
    }


@router.patch("/transcripts/{transcript_id}/segments/{segment_id}")
async def edit_transcript_segment(
    transcript_id: uuid.UUID,
    segment_id: uuid.UUID,
    body: SegmentEditRequest,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> dict:
    res = await db.execute(
        select(TranscriptSegment, Video)
        .join(Transcript, Transcript.id == TranscriptSegment.transcript_id)
        .join(Video, Video.id == Transcript.video_id)
        .where(
            TranscriptSegment.id == segment_id,
            Transcript.id == transcript_id,
            Video.owner_id == auth.user_id,
        )
    )
    row = res.first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transcript segment not found")

    seg: TranscriptSegment = row[0]
    seg.text = body.text.strip()
    if body.speaker_label is not None:
        seg.speaker_label = body.speaker_label.strip()
    seg.is_user_edited = True
    await db.commit()
    return {"id": str(seg.id), "text": seg.text, "is_user_edited": True}


@router.get("/videos/{video_id}/candidates")
async def list_clip_candidates(
    video_id: uuid.UUID,
    include_duplicates: bool = False,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    v_res = await db.execute(select(Video).where(Video.id == video_id, Video.owner_id == auth.user_id))
    if not v_res.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    stmt = (
        select(ClipCandidate)
        .where(ClipCandidate.video_id == video_id)
        .order_by(ClipCandidate.composite_score.desc())
    )
    if not include_duplicates:
        stmt = stmt.where(ClipCandidate.is_duplicate.is_(False))

    res = await db.execute(stmt)
    return [
        {
            "id": str(c.id),
            "start_ms": c.start_ms,
            "end_ms": c.end_ms,
            "title": c.title,
            "topic": c.topic,
            "description": c.description,
            "reason": c.reason,
            "scores": c.scores_jsonb,
            "composite_score": float(c.composite_score),
            "suggested_aspect_ratio": c.suggested_aspect_ratio,
            "suggested_caption_style": c.suggested_caption_style,
            "confidence": float(c.confidence),
            "is_duplicate": c.is_duplicate,
        }
        for c in res.scalars().all()
    ]
