"""Transcript, TranscriptSegment, AIAnalysis, and ClipCandidate models."""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, JSONType, TimestampMixin, UUIDPrimaryKeyMixin


class Transcript(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "transcripts"

    video_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("videos.id", ondelete="CASCADE"), nullable=False, index=True
    )
    provider: Mapped[str] = mapped_column(String(64), nullable=False)
    model: Mapped[str] = mapped_column(String(128), nullable=False)
    language: Mapped[str] = mapped_column(String(16), default="en", nullable=False)
    has_word_timestamps: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="completed", nullable=False)

    segments: Mapped[list["TranscriptSegment"]] = relationship(
        back_populates="transcript", cascade="all, delete-orphan"
    )


class TranscriptSegment(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "transcript_segments"
    __table_args__ = (
        CheckConstraint("end_ms > start_ms", name="end_after_start"),
        Index("ix_transcript_segments_order", "transcript_id", "segment_index"),
    )

    transcript_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("transcripts.id", ondelete="CASCADE"), nullable=False
    )
    segment_index: Mapped[int] = mapped_column(Integer, nullable=False)
    speaker_label: Mapped[str] = mapped_column(String(64), default="Speaker 1", nullable=False)
    start_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    end_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    words_jsonb: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    is_user_edited: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    transcript: Mapped["Transcript"] = relationship(back_populates="segments")


class AIAnalysis(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "ai_analyses"

    video_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("videos.id", ondelete="CASCADE"), nullable=False, index=True
    )
    provider: Mapped[str] = mapped_column(String(64), default="gemini", nullable=False)
    model: Mapped[str] = mapped_column(String(128), nullable=False)
    prompt_version: Mapped[str] = mapped_column(String(32), default="v1", nullable=False)
    target_duration_preset: Mapped[str] = mapped_column(String(32), default="60s", nullable=False)
    editing_style: Mapped[str] = mapped_column(String(64), default="clean_professional", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="queued", nullable=False)
    token_usage_jsonb: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    estimated_cost_usd: Mapped[float] = mapped_column(Numeric(10, 6), default=0, nullable=False)
    validated_output_jsonb: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    candidates: Mapped[list["ClipCandidate"]] = relationship(
        back_populates="analysis", cascade="all, delete-orphan"
    )


class ClipCandidate(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "clip_candidates"
    __table_args__ = (Index("ix_clip_candidates_video_time", "video_id", "start_ms", "end_ms"),)

    analysis_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("ai_analyses.id", ondelete="CASCADE"), nullable=False
    )
    video_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("videos.id", ondelete="CASCADE"), nullable=False
    )
    start_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    end_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    topic: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    reason: Mapped[str] = mapped_column(Text, default="", nullable=False)
    scores_jsonb: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    composite_score: Mapped[float] = mapped_column(Numeric(5, 2), default=0, nullable=False)
    suggested_aspect_ratio: Mapped[str] = mapped_column(String(16), default="9:16", nullable=False)
    suggested_caption_style: Mapped[str] = mapped_column(String(64), default="bold_creator", nullable=False)
    confidence: Mapped[float] = mapped_column(Numeric(4, 3), default=0, nullable=False)
    is_duplicate: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    analysis: Mapped["AIAnalysis"] = relationship(back_populates="candidates")
