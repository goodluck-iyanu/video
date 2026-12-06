"""BrandKit, Clip, EditingInstruction, RenderingJob, and ExportedFile models."""

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, JSONType, TimestampMixin, UUIDPrimaryKeyMixin


class BrandKit(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "brand_kits"

    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    organization_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    logo_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    colors_jsonb: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    font_family: Mapped[str] = mapped_column(String(120), default="Inter", nullable=False)
    subtitle_preset_jsonb: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    intro_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    outro_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    watermark_jsonb: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    default_export_jsonb: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)


class Clip(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "clips"
    __table_args__ = (Index("ix_clips_project_owner", "project_id", "owner_id"),)

    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    video_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("videos.id", ondelete="CASCADE"), nullable=False
    )
    candidate_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("clip_candidates.id", ondelete="SET NULL"), nullable=True
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    start_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    end_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    aspect_ratio: Mapped[str] = mapped_column(String(16), default="9:16", nullable=False)
    editing_style: Mapped[str] = mapped_column(String(64), default="clean_professional", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="draft", nullable=False)

    instructions: Mapped[list["EditingInstruction"]] = relationship(
        back_populates="clip", cascade="all, delete-orphan"
    )


class EditingInstruction(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "editing_instructions"
    __table_args__ = (UniqueConstraint("clip_id", "version"),)

    clip_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("clips.id", ondelete="CASCADE"), nullable=False
    )
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    brand_kit_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("brand_kits.id", ondelete="SET NULL"), nullable=True
    )
    crop_mode: Mapped[str] = mapped_column(String(32), default="auto", nullable=False)
    crop_keyframes_jsonb: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    subtitle_style_jsonb: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    audio_settings_jsonb: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    broll_assets_jsonb: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    effects_jsonb: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)

    clip: Mapped["Clip"] = relationship(back_populates="instructions")


class RenderingJob(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "rendering_jobs"
    __table_args__ = (Index("ix_rendering_jobs_owner_status", "owner_id", "status"),)

    clip_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("clips.id", ondelete="CASCADE"), nullable=False
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    job_type: Mapped[str] = mapped_column(String(32), default="export", nullable=False)
    queue_job_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    worker_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="queued", nullable=False)
    progress_pct: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    export_preset: Mapped[str] = mapped_column(String(64), default="tiktok_1080p", nullable=False)
    ffmpeg_exit_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    processing_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    cost_metrics_jsonb: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ExportedFile(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "exported_files"
    __table_args__ = (Index("ix_exported_files_owner", "owner_id", "created_at"),)

    rendering_job_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("rendering_jobs.id", ondelete="CASCADE"), nullable=False
    )
    clip_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("clips.id", ondelete="CASCADE"), nullable=False
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    storage_key: Mapped[str] = mapped_column(String(512), nullable=False)
    thumbnail_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    format: Mapped[str] = mapped_column(String(16), default="mp4", nullable=False)
    codec: Mapped[str] = mapped_column(String(16), default="h264", nullable=False)
    resolution: Mapped[str] = mapped_column(String(16), default="1080p", nullable=False)
    aspect_ratio: Mapped[str] = mapped_column(String(16), default="9:16", nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    watermarked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    download_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
