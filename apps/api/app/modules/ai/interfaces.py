"""Abstract AI provider interfaces so no product capability depends on one vendor."""

from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol

from app.modules.ai.schemas import (
    SocialMetadataResponse,
    StructuredTranscriptResponse,
    VideoAnalysisResponse,
)


@dataclass
class AIUsageMetrics:
    provider: str
    model: str
    operation: str
    input_tokens: int = 0
    output_tokens: int = 0
    cached_tokens: int = 0
    audio_seconds: float = 0.0
    estimated_cost_usd: float = 0.0
    extra: dict = field(default_factory=dict)


class VideoIntelligenceProvider(Protocol):
    name: str

    def analyze_video_chunk(
        self,
        *,
        video_path: Path | None,
        transcript_excerpt: str,
        filename: str,
        chunk_start_sec: float,
        chunk_end_sec: float,
        target_duration_preset: str,
        editing_style: str,
        target_platform: str,
        media_resolution: str = "low",
    ) -> tuple[VideoAnalysisResponse, AIUsageMetrics]: ...


class TranscriptionProvider(Protocol):
    name: str

    def transcribe_audio(
        self,
        *,
        audio_path: Path,
        language_hint: str | None = None,
    ) -> tuple[StructuredTranscriptResponse, AIUsageMetrics]: ...


class CopywritingProvider(Protocol):
    name: str

    def generate_social_metadata(
        self,
        *,
        clip_title: str,
        transcript_excerpt: str,
        target_platform: str,
        language: str = "en",
    ) -> tuple[SocialMetadataResponse, AIUsageMetrics]: ...
