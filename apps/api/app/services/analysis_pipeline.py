"""Long-form video chunking, signal extraction, transcription, and highlight pipeline."""

import math
import uuid
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai import AIAnalysis, ClipCandidate, Transcript, TranscriptSegment
from app.models.media import Video, VideoMetadata
from app.models.ops import APIUsage, Notification
from app.modules.ai.registry import build_gemini_provider, get_ai_model_config
from app.modules.ai.schemas import ClipSuggestion, validate_and_filter_clips
from app.services.credits import commit_reserved_credits, release_reserved_credits

DURATION_PRESETS: dict[str, tuple[float, float]] = {
    "15s": (10.0, 22.0),
    "30s": (20.0, 40.0),
    "45s": (35.0, 55.0),
    "60s": (45.0, 70.0),
    "90s": (70.0, 98.0),
}


def resolve_duration_bounds(
    preset: str, custom_min_sec: float | None = None, custom_max_sec: float | None = None
) -> tuple[float, float]:
    if preset == "custom" and custom_min_sec and custom_max_sec and custom_max_sec > custom_min_sec:
        return float(custom_min_sec), float(custom_max_sec)
    return DURATION_PRESETS.get(preset, (20.0, 70.0))


def estimate_analysis_credits(duration_sec: float, target_clips: int = 5, resolution: str = "1080p") -> int:
    minutes = max(1, math.ceil(duration_sec / 60.0)) if duration_sec > 0 else 1
    export_mult = 2 if resolution == "4k" else 1
    return minutes + max(1, target_clips) * export_mult


def plan_analysis_chunks(
    duration_sec: float, chunk_sec: float = 720.0, overlap_sec: float = 60.0
) -> list[tuple[float, float]]:
    """Split long videos into overlapping chunks while preserving accurate global timestamps."""
    if duration_sec <= 0:
        return []
    if duration_sec <= chunk_sec:
        return [(0.0, round(duration_sec, 3))]

    chunks: list[tuple[float, float]] = []
    start = 0.0
    step = max(60.0, chunk_sec - overlap_sec)
    while start < duration_sec:
        end = min(duration_sec, start + chunk_sec)
        chunks.append((round(start, 3), round(end, 3)))
        if end >= duration_sec:
            break
        start += step
    return chunks


def detect_scene_cuts(video_path: Path) -> list[float]:
    """Run PySceneDetect if available; return empty list cleanly if optional worker dep missing."""
    try:
        from scenedetect import ContentDetector, detect  # type: ignore
    except ImportError:
        return []
    if not video_path.exists():
        return []
    scene_list = detect(str(video_path), ContentDetector(threshold=27.0))
    return [round(scene[0].get_seconds(), 3) for scene in scene_list]


def detect_speech_segments(audio_path: Path) -> list[dict]:
    """Run Silero VAD if available; return empty list cleanly if optional worker dep missing."""
    try:
        from silero_vad import get_speech_timestamps, load_silero_vad, read_audio  # type: ignore
    except ImportError:
        return []
    if not audio_path.exists():
        return []
    model = load_silero_vad()
    wav = read_audio(str(audio_path))
    timestamps = get_speech_timestamps(wav, model, return_seconds=True)
    return [{"start": float(t["start"]), "end": float(t["end"])} for t in timestamps]


def transcribe_with_faster_whisper(audio_path: Path, model_size: str = "small") -> list[dict]:
    """Optional local faster-whisper transcription with word-level timestamps."""
    try:
        from faster_whisper import WhisperModel  # type: ignore
    except ImportError:
        return []
    if not audio_path.exists():
        return []
    model = WhisperModel(model_size, device="cpu", compute_type="int8")
    segments, _info = model.transcribe(str(audio_path), word_timestamps=True, vad_filter=True)
    results = []
    for seg in segments:
        words = [
            {"word": w.word.strip(), "start_ms": int(w.start * 1000), "end_ms": int(w.end * 1000)}
            for w in (seg.words or [])
        ]
        results.append(
            {
                "speaker": "Speaker 1",
                "start_ms": int(seg.start * 1000),
                "end_ms": max(int(seg.start * 1000) + 100, int(seg.end * 1000)),
                "text": seg.text.strip(),
                "words": words,
            }
        )
    return results


async def run_video_analysis_pipeline(
    db: AsyncSession,
    *,
    analysis: AIAnalysis,
    video: Video,
    credits_reserved: int,
    target_platform: str = "tiktok",
    custom_min_sec: float | None = None,
    custom_max_sec: float | None = None,
    video_path: Path | None = None,
    provider_override=None,
) -> list[ClipCandidate]:
    """Execute chunked multimodal analysis, validate timestamps, persist candidates, and settle credits."""
    analysis.status = "running"
    await db.flush()

    try:
        meta_res = await db.execute(select(VideoMetadata).where(VideoMetadata.video_id == video.id))
        meta = meta_res.scalar_one_or_none()
        duration_sec = float(meta.duration_sec) if meta and float(meta.duration_sec) > 0 else 60.0

        # Load existing transcript segments (user-verified or ASR-generated)
        t_res = await db.execute(
            select(Transcript)
            .where(Transcript.video_id == video.id)
            .order_by(Transcript.created_at.desc())
        )
        transcript = t_res.scalar_one_or_none()
        segments_text = ""
        if transcript:
            seg_res = await db.execute(
                select(TranscriptSegment)
                .where(TranscriptSegment.transcript_id == transcript.id)
                .order_by(TranscriptSegment.segment_index.asc())
            )
            segs = seg_res.scalars().all()
            segments_text = "\n".join(
                f"[{s.start_ms / 1000:.1f}s - {s.end_ms / 1000:.1f}s] {s.speaker_label}: {s.text}"
                for s in segs
            )

        cfg = await get_ai_model_config(db)
        provider = provider_override or build_gemini_provider(cfg)

        chunks = plan_analysis_chunks(duration_sec)
        all_raw_clips: list[ClipSuggestion] = []
        total_in = 0
        total_out = 0
        total_cached = 0
        total_cost = 0.0

        for chunk_start, chunk_end in chunks:
            excerpt = segments_text or f"Video file: {video.original_filename} ({duration_sec:.1f}s)."
            resp, metrics = provider.analyze_video_chunk(
                video_path=video_path,
                transcript_excerpt=excerpt,
                filename=video.original_filename,
                chunk_start_sec=chunk_start,
                chunk_end_sec=chunk_end,
                target_duration_preset=analysis.target_duration_preset,
                editing_style=analysis.editing_style,
                target_platform=target_platform,
                media_resolution="low",
            )
            all_raw_clips.extend(resp.clips)
            total_in += metrics.input_tokens
            total_out += metrics.output_tokens
            total_cached += metrics.cached_tokens
            total_cost += metrics.estimated_cost_usd

            db.add(
                APIUsage(
                    user_id=video.owner_id,
                    video_id=video.id,
                    job_id=analysis.id,
                    provider=metrics.provider,
                    model=metrics.model,
                    operation=metrics.operation,
                    input_tokens=metrics.input_tokens,
                    output_tokens=metrics.output_tokens,
                    cached_tokens=metrics.cached_tokens,
                    estimated_cost_usd=metrics.estimated_cost_usd,
                )
            )

        min_sec, max_sec = resolve_duration_bounds(
            analysis.target_duration_preset, custom_min_sec, custom_max_sec
        )
        validated = validate_and_filter_clips(
            all_raw_clips,
            video_duration_sec=duration_sec,
            min_duration_sec=min_sec,
            max_duration_sec=max_sec,
        )

        created_candidates: list[ClipCandidate] = []
        for clip_item, score, is_dup in validated:
            cand = ClipCandidate(
                analysis_id=analysis.id,
                video_id=video.id,
                start_ms=int(round(clip_item.start_time * 1000)),
                end_ms=int(round(clip_item.end_time * 1000)),
                title=clip_item.title,
                topic=clip_item.topic,
                description=clip_item.description,
                reason=clip_item.reason,
                scores_jsonb={
                    "opening_quality": clip_item.opening_quality,
                    "context_completeness": clip_item.context_completeness,
                    "audio_quality": clip_item.audio_quality,
                    "visual_quality": clip_item.visual_quality,
                    "interesting_score": clip_item.interesting_score,
                    "relevance_score": clip_item.relevance_score,
                },
                composite_score=score,
                suggested_aspect_ratio=clip_item.suggested_aspect_ratio,
                suggested_caption_style=clip_item.caption_style,
                confidence=clip_item.confidence,
                is_duplicate=is_dup,
            )
            db.add(cand)
            created_candidates.append(cand)

        analysis.status = "completed"
        analysis.completed_at = datetime.now(UTC)
        analysis.token_usage_jsonb = {
            "input_tokens": total_in,
            "output_tokens": total_out,
            "cached_tokens": total_cached,
        }
        analysis.estimated_cost_usd = round(total_cost, 6)
        analysis.validated_output_jsonb = {"candidate_count": len(created_candidates)}

        if credits_reserved > 0:
            await commit_reserved_credits(
                db,
                owner_id=video.owner_id,
                amount=credits_reserved,
                idempotency_key=f"commit:analysis:{analysis.id}",
                reason=f"Video AI analysis ({len(created_candidates)} clip candidates)",
                reference_type="ai_analysis",
                reference_id=analysis.id,
            )

        db.add(
            Notification(
                user_id=video.owner_id,
                event_type="clips_generated",
                title="AI Clip Analysis Complete",
                body=f"Generated {len([c for c in created_candidates if not c.is_duplicate])} clip candidates.",
                metadata_jsonb={"video_id": str(video.id), "analysis_id": str(analysis.id)},
            )
        )
        await db.commit()
        return created_candidates
    except Exception as exc:
        analysis.status = "failed"
        analysis.error_message = str(exc)[:500]
        if credits_reserved > 0:
            await release_reserved_credits(
                db,
                owner_id=video.owner_id,
                amount=credits_reserved,
                idempotency_key=f"release:analysis:{analysis.id}",
                reason="Released reserved credits after failed AI analysis",
                reference_type="ai_analysis",
                reference_id=analysis.id,
            )
        await db.commit()
        raise


async def upsert_transcript_segments(
    db: AsyncSession,
    *,
    video_id: uuid.UUID,
    provider: str,
    model: str,
    language: str,
    has_word_timestamps: bool,
    segments: list[dict],
) -> Transcript:
    transcript = Transcript(
        video_id=video_id,
        provider=provider,
        model=model,
        language=language,
        has_word_timestamps=has_word_timestamps,
        status="completed",
    )
    db.add(transcript)
    await db.flush()
    for idx, seg in enumerate(segments):
        db.add(
            TranscriptSegment(
                transcript_id=transcript.id,
                segment_index=idx,
                speaker_label=seg.get("speaker", "Speaker 1"),
                start_ms=int(seg["start_ms"]),
                end_ms=int(seg["end_ms"]),
                text=seg["text"],
                words_jsonb=seg.get("words", []),
                is_user_edited=False,
            )
        )
    await db.commit()
    await db.refresh(transcript)
    return transcript
