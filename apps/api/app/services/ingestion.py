"""Media validation, URL classification, ffprobe metadata extraction, and ingestion helpers."""

import json
import subprocess
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

from app.core.config import get_settings
from app.core.security import validate_public_https_url

ALLOWED_EXTENSIONS = {".mp4", ".mov", ".webm", ".mkv", ".m4v"}
ALLOWED_MIME_TYPES = {
    "video/mp4",
    "video/quicktime",
    "video/webm",
    "video/x-matroska",
    "application/octet-stream",
}


@dataclass
class UrlClassification:
    category: str  # direct_media | cloud_import | official_integration_required | unsupported
    importable: bool
    provider: str
    reason: str


def validate_video_filename_and_size(filename: str, size_bytes: int, max_upload_mb: int) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError(f"Unsupported format '{ext or 'unknown'}'. Allowed: MP4, MOV, WebM, MKV.")
    if size_bytes <= 0:
        raise ValueError("File size must be greater than zero.")
    max_bytes = max_upload_mb * 1024 * 1024
    if size_bytes > max_bytes:
        raise ValueError(f"File exceeds plan limit of {max_upload_mb} MB.")
    return ext


def validate_media_magic_bytes(header: bytes) -> bool:
    """Check ISO-BMFF (MP4/MOV) or Matroska/EBML (WebM/MKV) container signatures."""
    if len(header) < 12:
        return False
    # MP4 / MOV: 'ftyp' at byte offset 4
    if header[4:8] == b"ftyp":
        return True
    # WebM / MKV: EBML header 0x1A 0x45 0xDF 0xA3
    if header[:4] == b"\x1a\x45\xdf\xa3":
        return True
    return False


def classify_import_url(raw_url: str) -> UrlClassification:
    """Validate SSRF safety and distinguish direct/cloud imports from restricted platforms."""
    clean_url = validate_public_https_url(raw_url, resolve_dns=False)
    parsed = urlparse(clean_url)
    host = (parsed.hostname or "").lower()
    path_lower = parsed.path.lower()

    if any(d in host for d in ("youtube.com", "youtu.be")):
        return UrlClassification(
            category="official_integration_required",
            importable=False,
            provider="youtube",
            reason=(
                "YouTube Data API does not provide third-party video downloading. "
                "Upload your creator source file directly or import from authorized cloud storage."
            ),
        )
    if "tiktok.com" in host:
        return UrlClassification(
            category="official_integration_required",
            importable=False,
            provider="tiktok",
            reason=(
                "TikTok's official API supports creator posting, not general video downloading. "
                "Upload your source video directly."
            ),
        )
    if "instagram.com" in host:
        return UrlClassification(
            category="official_integration_required",
            importable=False,
            provider="instagram",
            reason=(
                "Instagram Graph API does not permit arbitrary video downloading. "
                "Upload your creator-owned media file directly."
            ),
        )
    if "drive.google.com" in host:
        return UrlClassification(
            category="cloud_import",
            importable=True,
            provider="gdrive",
            reason="Google Drive file import supported via authorized OAuth connection.",
        )
    if "dropbox.com" in host or "dl.dropboxusercontent.com" in host:
        return UrlClassification(
            category="cloud_import",
            importable=True,
            provider="dropbox",
            reason="Dropbox file import supported via authorized OAuth connection.",
        )
    if "1drv.ms" in host or "onedrive.live.com" in host:
        return UrlClassification(
            category="cloud_import",
            importable=True,
            provider="onedrive",
            reason="OneDrive file import supported via authorized OAuth connection.",
        )
    if any(path_lower.endswith(ext) for ext in ALLOWED_EXTENSIONS):
        return UrlClassification(
            category="direct_media",
            importable=True,
            provider="url",
            reason="Direct creator-hosted media file URL eligible for authorized retrieval.",
        )
    return UrlClassification(
        category="unsupported",
        importable=False,
        provider="unknown",
        reason="URL must point to an authorized cloud drive or direct MP4/MOV/WebM/MKV media file.",
    )


def probe_media_file(file_path: Path) -> dict:
    """Run ffprobe safely (shell=False) to extract stream and container metadata."""
    settings = get_settings()
    cmd = [
        settings.ffprobe_bin,
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(file_path),
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30, check=False)
    except FileNotFoundError as exc:
        raise RuntimeError(f"ffprobe binary not found ({settings.ffprobe_bin})") from exc

    if proc.returncode != 0:
        raise RuntimeError(f"ffprobe failed with exit code {proc.returncode}")

    info = json.loads(proc.stdout or "{}")
    streams = info.get("streams", [])
    fmt = info.get("format", {})
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), {})
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), {})

    fps_raw = str(v_stream.get("r_frame_rate", "0/1"))
    fps = 0.0
    if "/" in fps_raw:
        num, den = fps_raw.split("/", 1)
        if float(den) > 0:
            fps = round(float(num) / float(den), 3)

    return {
        "duration_sec": float(fmt.get("duration") or v_stream.get("duration") or 0.0),
        "width": int(v_stream.get("width") or 0),
        "height": int(v_stream.get("height") or 0),
        "fps": fps,
        "video_codec": str(v_stream.get("codec_name") or ""),
        "audio_codec": str(a_stream.get("codec_name") or ""),
        "sample_rate": int(a_stream.get("sample_rate") or 0),
        "channels": int(a_stream.get("channels") or 0),
        "bitrate_bps": int(fmt.get("bit_rate") or 0),
        "size_bytes": int(fmt.get("size") or file_path.stat().st_size),
    }
