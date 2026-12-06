"""Export all SQLAlchemy models for Alembic autogenerate and metadata creation."""

from app.models.ai import AIAnalysis, ClipCandidate, Transcript, TranscriptSegment
from app.models.base import Base
from app.models.billing import (
    CreditBalance,
    CreditTransaction,
    Payment,
    PaymentWebhook,
    PricingPlan,
    Subscription,
)
from app.models.editing import BrandKit, Clip, EditingInstruction, ExportedFile, RenderingJob
from app.models.identity import Organization, Profile, Team, TeamMembership, User
from app.models.media import Project, StorageRecord, Video, VideoMetadata
from app.models.ops import (
    APIUsage,
    AuditLog,
    ConnectedAccount,
    Notification,
    PlatformSetting,
    SupportTicket,
)

__all__ = [
    "Base",
    "User",
    "Profile",
    "Organization",
    "Team",
    "TeamMembership",
    "Project",
    "Video",
    "VideoMetadata",
    "StorageRecord",
    "Transcript",
    "TranscriptSegment",
    "AIAnalysis",
    "ClipCandidate",
    "BrandKit",
    "Clip",
    "EditingInstruction",
    "RenderingJob",
    "ExportedFile",
    "PricingPlan",
    "Subscription",
    "CreditBalance",
    "CreditTransaction",
    "Payment",
    "PaymentWebhook",
    "ConnectedAccount",
    "APIUsage",
    "Notification",
    "SupportTicket",
    "AuditLog",
    "PlatformSetting",
]
