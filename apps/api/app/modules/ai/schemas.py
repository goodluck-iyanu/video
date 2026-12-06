"""AI provider schemas, timestamp validation, composite scoring, and deduplication."""

from pydantic import BaseModel, Field, model_validator


class ChapterItem(BaseModel):
    start_time: float = Field(ge=0.0)
    end_time: float = Field(gt=0.0)
    title: str = Field(min_length=1, max_length=200)

    @model_validator(mode="after")
    def check_order(self) -> "ChapterItem":
        if self.end_time <= self.start_time:
            raise ValueError("Chapter end_time must exceed start_time")
        return self


class ClipSuggestion(BaseModel):
    start_time: float = Field(ge=0.0)
    end_time: float = Field(gt=0.0)
    title: str = Field(min_length=1, max_length=240)
    topic: str = Field(default="General", max_length=120)
    description: str = Field(default="", max_length=1000)
    reason: str = Field(default="", max_length=1000)
    opening_quality: int = Field(ge=1, le=10, default=7)
    context_completeness: int = Field(ge=1, le=10, default=7)
    audio_quality: int = Field(ge=1, le=10, default=7)
    visual_quality: int = Field(ge=1, le=10, default=7)
    interesting_score: int = Field(ge=1, le=10, default=7)
    relevance_score: int = Field(ge=1, le=10, default=7)
    suggested_aspect_ratio: str = Field(default="9:16", pattern="^(9:16|16:9|1:1)$")
    caption_style: str = Field(default="bold_creator", max_length=64)
    confidence: float = Field(ge=0.0, le=1.0, default=0.8)
    keywords: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def check_order(self) -> "ClipSuggestion":
        if self.end_time <= self.start_time:
            raise ValueError("Clip end_time must exceed start_time")
        return self


class VideoAnalysisResponse(BaseModel):
    summary: str = ""
    chapters: list[ChapterItem] = Field(default_factory=list)
    clips: list[ClipSuggestion] = Field(default_factory=list)


class SocialMetadataResponse(BaseModel):
    titles: list[str] = Field(default_factory=list)
    description: str = ""
    hashtags: list[str] = Field(default_factory=list)
    broll_suggestions: list[str] = Field(default_factory=list)


class TranscriptSegmentItem(BaseModel):
    speaker: str = "Speaker 1"
    start_time: float = Field(ge=0.0)
    end_time: float = Field(gt=0.0)
    text: str


class StructuredTranscriptResponse(BaseModel):
    language_detected: str = "en"
    segments: list[TranscriptSegmentItem] = Field(default_factory=list)


def compute_composite_score(clip: ClipSuggestion) -> float:
    weighted = (
        clip.context_completeness * 0.25
        + clip.opening_quality * 0.22
        + clip.interesting_score * 0.20
        + clip.relevance_score * 0.13
        + clip.audio_quality * 0.10
        + clip.visual_quality * 0.10
    )
    return round(weighted, 2)


def _iou_seconds(a: ClipSuggestion, b: ClipSuggestion) -> float:
    inter = max(0.0, min(a.end_time, b.end_time) - max(a.start_time, b.start_time))
    if inter <= 0:
        return 0.0
    union = max(a.end_time, b.end_time) - min(a.start_time, b.start_time)
    return inter / union if union > 0 else 0.0


def validate_and_filter_clips(
    clips: list[ClipSuggestion],
    *,
    video_duration_sec: float,
    min_duration_sec: float = 10.0,
    max_duration_sec: float = 120.0,
    iou_threshold: float = 0.45,
) -> list[tuple[ClipSuggestion, float, bool]]:
    """
    Validate clip timestamps against actual media duration, filter invalid ranges,
    score each clip, and flag/deduplicate overlapping candidates.
    Returns list of (clip, composite_score, is_duplicate).
    """
    valid: list[tuple[ClipSuggestion, float]] = []
    for clip in clips:
        if video_duration_sec <= 0:
            continue
        if clip.start_time >= video_duration_sec:
            continue
        clamped_end = min(clip.end_time, video_duration_sec)
        dur = clamped_end - clip.start_time
        if dur < min_duration_sec or dur > max_duration_sec:
            continue
        if clamped_end != clip.end_time:
            clip = clip.model_copy(update={"end_time": round(clamped_end, 3)})
        valid.append((clip, compute_composite_score(clip)))

    valid.sort(key=lambda item: item[1], reverse=True)
    kept: list[ClipSuggestion] = []
    results: list[tuple[ClipSuggestion, float, bool]] = []
    for clip, score in valid:
        is_dup = any(_iou_seconds(clip, prev) >= iou_threshold for prev in kept)
        if not is_dup:
            kept.append(clip)
        results.append((clip, score, is_dup))
    return results
