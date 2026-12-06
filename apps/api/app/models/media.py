"""Project, Video, VideoMetadata, and StorageRecord models."""

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, JSONType, TimestampMixin, UUIDPrimaryKeyMixin


class Project(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "projects"
    __table_args__ = (Index("ix_projects_owner_created", "owner_id", "created_at"),)

    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    organization_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True
    )
    folder_name: Mapped[str] = mapped_column(String(120), default="General", nullable=False)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="draft", nullable=False, index=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    videos: Mapped[list["Video"]] = relationship(back_populates="project", cascade="all, delete-orphan")


class Video(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "videos"
    __table_args__ = (Index("ix_videos_project_owner", "project_id", "owner_id"),)

    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    source_type: Mapped[str] = mapped_column(String(32), default="upload", nullable=False)
    source_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    original_filename: Mapped[str] = mapped_column(String(512), default="", nullable=False)
    rights_attested: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    rights_attested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    rights_ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="pending_upload", nullable=False, index=True)
    original_storage_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    proxy_storage_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    audio_storage_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    project: Mapped["Project"] = relationship(back_populates="videos")
    video_metadata: Mapped["VideoMetadata | None"] = relationship(
        back_populates="video", uselist=False, cascade="all, delete-orphan"
    )


class VideoMetadata(Base):
    __tablename__ = "video_metadata"

    video_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("videos.id", ondelete="CASCADE"), primary_key=True
    )
    duration_sec: Mapped[float] = mapped_column(Numeric(10, 3), default=0, nullable=False)
    width: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    height: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    fps: Mapped[float] = mapped_column(Numeric(7, 3), default=0, nullable=False)
    video_codec: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    audio_codec: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    sample_rate: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    channels: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    bitrate_bps: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    scene_cuts_jsonb: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    vad_segments_jsonb: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)

    video: Mapped["Video"] = relationship(back_populates="video_metadata")


class StorageRecord(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "storage_records"
    __table_args__ = (Index("ix_storage_owner_kind", "owner_id", "kind"),)

    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    video_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("videos.id", ondelete="SET NULL"), nullable=True
    )
    bucket: Mapped[str] = mapped_column(String(128), nullable=False)
    object_key: Mapped[str] = mapped_column(String(512), unique=True, nullable=False)
    kind: Mapped[str] = mapped_column(String(32), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    checksum_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
