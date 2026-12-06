"""Professional Advanced SubStation Alpha (.ass) subtitle & animated caption generator."""

from pathlib import Path

SUBTITLE_PRESETS: dict[str, dict] = {
    "clean": {
        "font_family": "DejaVu Sans",
        "font_size": 48,
        "bold": False,
        "primary_color": "#FFFFFF",
        "highlight_color": "#3B82F6",
        "outline_color": "#000000",
        "position": "bottom",
        "words_per_line": 6,
        "karaoke": False,
    },
    "bold_creator": {
        "font_family": "DejaVu Sans",
        "font_size": 60,
        "bold": True,
        "primary_color": "#FFFFFF",
        "highlight_color": "#FACC15",
        "outline_color": "#000000",
        "position": "bottom",
        "words_per_line": 4,
        "karaoke": True,
    },
    "karaoke": {
        "font_family": "DejaVu Sans",
        "font_size": 58,
        "bold": True,
        "primary_color": "#FFFFFF",
        "highlight_color": "#22C55E",
        "outline_color": "#000000",
        "position": "middle",
        "words_per_line": 3,
        "karaoke": True,
    },
    "minimal": {
        "font_family": "DejaVu Sans",
        "font_size": 42,
        "bold": False,
        "primary_color": "#F8FAFC",
        "highlight_color": "#38BDF8",
        "outline_color": "#0F172A",
        "position": "bottom",
        "words_per_line": 7,
        "karaoke": False,
    },
    "podcast": {
        "font_family": "DejaVu Sans",
        "font_size": 54,
        "bold": True,
        "primary_color": "#FFFFFF",
        "highlight_color": "#F59E0B",
        "outline_color": "#000000",
        "position": "bottom",
        "words_per_line": 4,
        "karaoke": True,
    },
    "educational": {
        "font_family": "DejaVu Sans",
        "font_size": 46,
        "bold": True,
        "primary_color": "#FFFFFF",
        "highlight_color": "#60A5FA",
        "outline_color": "#0F172A",
        "position": "bottom",
        "words_per_line": 6,
        "karaoke": False,
    },
}


def hex_to_ass_color(hex_color: str, alpha_hex: str = "00") -> str:
    cleaned = hex_color.strip().lstrip("#")
    if len(cleaned) != 6:
        return "&H00FFFFFF"
    rr, gg, bb = cleaned[0:2], cleaned[2:4], cleaned[4:6]
    return f"&H{alpha_hex.upper()}{bb.upper()}{gg.upper()}{rr.upper()}"


def escape_ass_text(text: str) -> str:
    return text.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}").replace("\n", "\\N")


def format_ass_timestamp(ms: int) -> str:
    ms = max(0, ms)
    cs = (ms // 10) % 100
    sec = (ms // 1000) % 60
    mins = (ms // 60000) % 60
    hrs = ms // 3600000
    return f"{hrs}:{mins:02d}:{sec:02d}.{cs:02d}"


def build_ass_subtitles(
    segments: list[dict],
    *,
    clip_start_ms: int,
    clip_end_ms: int,
    play_res_x: int = 1080,
    play_res_y: int = 1920,
    style_overrides: dict | None = None,
) -> str:
    """Compile transcript segments/words relative to [clip_start_ms, clip_end_ms] into UTF-8 .ass."""
    preset_name = (style_overrides or {}).get("preset", "bold_creator")
    cfg = {**SUBTITLE_PRESETS.get(preset_name, SUBTITLE_PRESETS["bold_creator"]), **(style_overrides or {})}

    alignment = 2  # bottom-center
    margin_v = int(play_res_y * 0.14)  # safe zone above TikTok/Reels bottom UI
    if cfg.get("position") == "top":
        alignment = 8
        margin_v = int(play_res_y * 0.12)
    elif cfg.get("position") == "middle":
        alignment = 5
        margin_v = 0

    primary_ass = hex_to_ass_color(str(cfg.get("primary_color", "#FFFFFF")))
    highlight_ass = hex_to_ass_color(str(cfg.get("highlight_color", "#FACC15")))
    outline_ass = hex_to_ass_color(str(cfg.get("outline_color", "#000000")))
    bold_flag = -1 if cfg.get("bold", True) else 0
    font_name = str(cfg.get("font_family", "DejaVu Sans"))
    font_size = int(cfg.get("font_size", 54))
    words_per_line = max(1, int(cfg.get("words_per_line", 4)))
    use_karaoke = bool(cfg.get("karaoke", True))

    header = "\n".join(
        [
            "[Script Info]",
            "ScriptType: v4.00+",
            f"PlayResX: {play_res_x}",
            f"PlayResY: {play_res_y}",
            "ScaledBorderAndShadow: yes",
            "",
            "[V4+ Styles]",
            (
                "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, "
                "BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, "
                "BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding"
            ),
            (
                f"Style: Default,{font_name},{font_size},{highlight_ass},{primary_ass},"
                f"{outline_ass},&H80000000,{bold_flag},0,0,0,100,100,0,0,1,4,2,"
                f"{alignment},48,48,{margin_v},1"
            ),
            "",
            "[Events]",
            "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
        ]
    )

    events: list[str] = []
    for seg in segments:
        seg_start = int(seg["start_ms"])
        seg_end = int(seg["end_ms"])
        if seg_end <= clip_start_ms or seg_start >= clip_end_ms:
            continue

        words = seg.get("words") or []
        if words and use_karaoke:
            clip_words = [
                w
                for w in words
                if int(w["end_ms"]) > clip_start_ms and int(w["start_ms"]) < clip_end_ms
            ]
            for i in range(0, len(clip_words), words_per_line):
                chunk = clip_words[i : i + words_per_line]
                if not chunk:
                    continue
                ev_start = max(0, int(chunk[0]["start_ms"]) - clip_start_ms)
                ev_end = min(clip_end_ms - clip_start_ms, int(chunk[-1]["end_ms"]) - clip_start_ms)
                if ev_end <= ev_start:
                    continue
                parts = []
                for w in chunk:
                    dur_cs = max(5, (int(w["end_ms"]) - int(w["start_ms"])) // 10)
                    parts.append(f"{{\\kf{dur_cs}}}{escape_ass_text(str(w['word']))}")
                line = " ".join(parts)
                events.append(
                    f"Dialogue: 0,{format_ass_timestamp(ev_start)},"
                    f"{format_ass_timestamp(ev_end)},Default,,0,0,0,,{line}"
                )
        else:
            ev_start = max(0, seg_start - clip_start_ms)
            ev_end = min(clip_end_ms - clip_start_ms, seg_end - clip_start_ms)
            if ev_end <= ev_start:
                continue
            tokens = str(seg["text"]).split()
            if not tokens:
                continue
            groups = [tokens[i : i + words_per_line] for i in range(0, len(tokens), words_per_line)]
            step_ms = max(200, (ev_end - ev_start) // len(groups))
            for idx, grp in enumerate(groups):
                g_start = ev_start + idx * step_ms
                g_end = ev_end if idx == len(groups) - 1 else min(ev_end, g_start + step_ms)
                if g_end <= g_start:
                    continue
                line_text = escape_ass_text(" ".join(grp))
                events.append(
                    f"Dialogue: 0,{format_ass_timestamp(g_start)},"
                    f"{format_ass_timestamp(g_end)},Default,,0,0,0,,{line_text}"
                )

    return header + "\n" + "\n".join(events) + "\n"


def write_ass_file(content: str, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(content, encoding="utf-8")
    return dest
