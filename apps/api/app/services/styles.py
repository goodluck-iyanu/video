"""Creative editing style presets and platform export specifications."""

EDITING_STYLES: dict[str, dict] = {
    "clean_professional": {
        "label": "Clean Professional",
        "subtitle_preset": "clean",
        "zoom_punch": False,
        "silence_trim_ms": 0,
        "audio_lufs": -14,
        "crop_smoothing_alpha": 0.16,
    },
    "podcast_viral": {
        "label": "Podcast Viral Style",
        "subtitle_preset": "bold_creator",
        "zoom_punch": True,
        "silence_trim_ms": 650,
        "audio_lufs": -14,
        "crop_smoothing_alpha": 0.22,
    },
    "educational": {
        "label": "Educational Style",
        "subtitle_preset": "educational",
        "zoom_punch": False,
        "silence_trim_ms": 700,
        "audio_lufs": -14,
        "crop_smoothing_alpha": 0.14,
    },
    "business": {
        "label": "Business Style",
        "subtitle_preset": "minimal",
        "zoom_punch": False,
        "silence_trim_ms": 0,
        "audio_lufs": -15,
        "crop_smoothing_alpha": 0.15,
    },
    "documentary": {
        "label": "Documentary Style",
        "subtitle_preset": "clean",
        "zoom_punch": False,
        "silence_trim_ms": 0,
        "audio_lufs": -16,
        "crop_smoothing_alpha": 0.12,
    },
    "cinematic": {
        "label": "Cinematic Style",
        "subtitle_preset": "minimal",
        "zoom_punch": False,
        "silence_trim_ms": 0,
        "audio_lufs": -16,
        "crop_smoothing_alpha": 0.10,
    },
    "minimalist": {
        "label": "Minimalist Style",
        "subtitle_preset": "minimal",
        "zoom_punch": False,
        "silence_trim_ms": 0,
        "audio_lufs": -15,
        "crop_smoothing_alpha": 0.12,
    },
    "fast_paced_social": {
        "label": "Fast-Paced Social Media",
        "subtitle_preset": "karaoke",
        "zoom_punch": True,
        "silence_trim_ms": 500,
        "audio_lufs": -13,
        "crop_smoothing_alpha": 0.24,
    },
    "storytelling": {
        "label": "Storytelling Style",
        "subtitle_preset": "podcast",
        "zoom_punch": False,
        "silence_trim_ms": 0,
        "audio_lufs": -14,
        "crop_smoothing_alpha": 0.15,
    },
}

EXPORT_PLATFORM_PRESETS: dict[str, dict] = {
    "tiktok": {"aspect_ratio": "9:16", "resolution": "1080p", "codec": "h264", "max_fps": 60},
    "instagram_reels": {"aspect_ratio": "9:16", "resolution": "1080p", "codec": "h264", "max_fps": 60},
    "youtube_shorts": {"aspect_ratio": "9:16", "resolution": "1080p", "codec": "h264", "max_fps": 60},
    "facebook_reels": {"aspect_ratio": "9:16", "resolution": "1080p", "codec": "h264", "max_fps": 30},
    "general_horizontal": {"aspect_ratio": "16:9", "resolution": "1080p", "codec": "h264", "max_fps": 60},
    "general_square": {"aspect_ratio": "1:1", "resolution": "1080p", "codec": "h264", "max_fps": 60},
}

RESOLUTION_MAP: dict[str, dict[str, tuple[int, int]]] = {
    "720p": {"9:16": (720, 1280), "16:9": (1280, 720), "1:1": (720, 720)},
    "1080p": {"9:16": (1080, 1920), "16:9": (1920, 1080), "1:1": (1080, 1080)},
    "4k": {"9:16": (2160, 3840), "16:9": (3840, 2160), "1:1": (2160, 2160)},
}


def get_style_config(style_name: str) -> dict:
    return EDITING_STYLES.get(style_name, EDITING_STYLES["clean_professional"])


def resolve_output_dimensions(resolution: str, aspect_ratio: str) -> tuple[int, int]:
    res_bucket = RESOLUTION_MAP.get(resolution, RESOLUTION_MAP["1080p"])
    return res_bucket.get(aspect_ratio, res_bucket["9:16"])
