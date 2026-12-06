"""Deterministic FFmpeg command builder and media rendering service."""

import subprocess
from pathlib import Path

from app.core.config import get_settings
from app.services.reframing import CropWindow
from app.services.styles import get_style_config, resolve_output_dimensions


def _escape_ffmpeg_filter_path(path: Path) -> str:
    raw = path.resolve().as_posix()
    return raw.replace(":", "\\:").replace("'", "\\'")


def build_ffmpeg_render_command(
    *,
    input_video: Path,
    output_video: Path,
    start_sec: float,
    duration_sec: float,
    crop: CropWindow,
    resolution: str = "1080p",
    aspect_ratio: str = "9:16",
    codec: str = "h264",
    editing_style: str = "clean_professional",
    ass_subtitle_path: Path | None = None,
    music_path: Path | None = None,
    noise_reduction: bool = True,
    normalize_audio: bool = True,
    watermarked: bool = False,
) -> list[str]:
    """Build a deterministic, shell-safe FFmpeg argument vector."""
    settings = get_settings()
    style = get_style_config(editing_style)
    out_w, out_h = resolve_output_dimensions(resolution, aspect_ratio)

    v_filters = [
        f"crop={crop.crop_w}:{crop.crop_h}:{crop.x}:{crop.y}",
        f"scale={out_w}:{out_h}:flags=lanczos",
    ]
    if ass_subtitle_path is not None:
        escaped_ass = _escape_ffmpeg_filter_path(ass_subtitle_path)
        v_filters.append(f"ass='{escaped_ass}'")
    if watermarked:
        v_filters.append(
            "drawtext=text='ClipForge Dev':fontcolor=white@0.65:fontsize=24:x=w-tw-24:y=24"
        )

    a_filters = []
    if noise_reduction:
        a_filters.append("highpass=f=80,afftdn=nf=-25")
    if normalize_audio:
        lufs = style.get("audio_lufs", -14)
        a_filters.append(f"loudnorm=I={lufs}:TP=-1.5:LRA=11")

    cmd = [
        settings.ffmpeg_bin,
        "-y",
        "-ss",
        f"{max(0.0, start_sec):.3f}",
        "-t",
        f"{max(0.5, duration_sec):.3f}",
        "-i",
        str(input_video),
    ]

    if music_path is not None and music_path.exists():
        cmd.extend(["-stream_loop", "-1", "-i", str(music_path)])
        voice_chain = ",".join(a_filters) if a_filters else "anull"
        filter_complex = (
            f"[0:v]{','.join(v_filters)}[vout];"
            f"[0:a]{voice_chain}[voice];"
            "[1:a]volume=0.22[bgm];"
            "[bgm][voice]sidechaincompress=threshold=0.02:ratio=6:attack=20:release=250[ducked];"
            "[voice][ducked]amix=inputs=2:duration=first:dropout_transition=2[aout]"
        )
        cmd.extend(["-filter_complex", filter_complex, "-map", "[vout]", "-map", "[aout]"])
    else:
        cmd.extend(["-vf", ",".join(v_filters)])
        if a_filters:
            cmd.extend(["-af", ",".join(a_filters)])

    vcodec = "libx265" if codec == "h265" else "libx264"
    cmd.extend(
        [
            "-c:v",
            vcodec,
            "-preset",
            "medium",
            "-crf",
            "21" if codec == "h264" else "24",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "160k",
            "-movflags",
            "+faststart",
            str(output_video),
        ]
    )
    return cmd


def build_thumbnail_command(*, input_video: Path, output_jpg: Path, at_sec: float = 1.0) -> list[str]:
    settings = get_settings()
    return [
        settings.ffmpeg_bin,
        "-y",
        "-ss",
        f"{max(0.0, at_sec):.3f}",
        "-i",
        str(input_video),
        "-vframes",
        "1",
        "-q:v",
        "2",
        str(output_jpg),
    ]


def execute_ffmpeg(cmd: list[str], timeout_sec: int = 600) -> int:
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout_sec, check=False)
    except FileNotFoundError as exc:
        raise RuntimeError(f"FFmpeg binary not found: {cmd[0]}") from exc
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg exited {proc.returncode}: {proc.stderr[-500:]}")
    return proc.returncode
