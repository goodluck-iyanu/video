# Video Processing Pipeline — ClipForge Dev

All heavy media operations execute asynchronously in dedicated `ingest` and `render` worker processes—never inside FastAPI HTTP handlers.

## 1. Ingestion & Normalization (`ingest` worker)
1. Download/stream uploaded file from R2 (or verify authorized source).
2. Run `ffprobe -v quiet -print_format json -show_format -show_streams` to extract duration, resolution, FPS, codecs, pixel format, and audio channels. Reject invalid/corrupt files or files exceeding plan limits.
3. Generate two working artifacts:
   - **Analysis Proxy:** `480p` max height, `libx264` `-preset veryfast` `-crf 28`, AAC mono `64k` (keeps Gemini Files API upload small and fast).
   - **Audio Track:** `16kHz` mono `PCM WAV` for `Silero VAD` and `faster-whisper`.
4. Run **Silero VAD** (speech/silence timestamp intervals) and **PySceneDetect** (`ContentDetector` shot boundaries).

## 2. Transcription & Alignment (`analyze` worker)
- **Default:** `faster-whisper` (`int8` on CPU or `float16` on GPU) with `word_timestamps=True` + VAD filter.
- **Cloud Alternatives:** `gemini-3.5-transcribe` or OpenAI `gpt-4o-transcribe` when configured.
- **Accuracy Integrity:** Mark `has_word_timestamps` accurately; allow users to edit transcript text in Studio before rendering so unverified ASR errors are never burned in blindly.

## 3. Smart Reframing (16:9 -> 9:16 / 1:1)
1. Sample frames across `[start_ms, end_ms]` at 5–10 FPS.
2. Run **MediaPipe Face Detection** to locate speaker face bounding boxes.
3. For multi-speaker frames, prioritize the active speaker (using mouth/jaw variance or optional diarization track).
4. **Camera Path Smoothing:** Apply Exponential Moving Average (EMA) + dead-zone hysteresis (`±5%` frame width) and clamp max horizontal velocity so the virtual camera does not jitter or snap abruptly.
5. **Fallback & Manual Override:** If no face is detected (e.g., screencast/B-roll), fall back to center-crop or letterboxed padded fit (`blur-bg` / `solid-bg`) depending on editing style; manual user crop keyframes always override auto-tracking.

## 4. Subtitle & Caption Engine (`.ass`)
- Generates Advanced SubStation Alpha (`.ass`) subtitle files rendered deterministically via FFmpeg `ass=` filter with bundled Unicode-safe fonts (e.g., Inter, Montserrat, Noto Sans).
- Supports presets:
  - Clean minimal, Bold creator, Word-by-word karaoke (`\kf`/`\k` timing tags), Podcast style, Educational, and Custom Brand Kit styles.
  - Configurable font, size, weight, primary color, highlight color, outline/shadow/box background, safe-zone Y-position (respecting TikTok/Reels/Shorts bottom/right UI overlays), max words per line, and subtle pop-in animation.

## 5. Audio Processing & Final FFmpeg Render (`render` worker)
- **Noise Reduction & Normalization:** `highpass=f=80`, optional `afftdn=nf=-25`, EBU R128 two-pass or dynamic `loudnorm=I=-14:TP=-1.5:LRA=11`.
- **Silence Removal (Optional per style):** Uses Silero VAD gaps `> 550ms` to tighten pacing without clipping breath tails (leaves `80ms` padding).
- **Music Ducking:** If user supplies/selects licensed background music, applies FFmpeg `sidechaincompress` keyed by the speech stream (`threshold=0.02:ratio=6:attack=20:release=250`).
- **Export Presets:**
  - MP4 (`+faststart`), H.264 (`libx264`, `yuv420p`) or H.265 (`libx265`), `720p` / `1080p` / `4K` (upscale prohibited if source < target unless explicit), `9:16` (`1080x1920`), `16:9` (`1920x1080`), `1:1` (`1080x1080`).
  - Watermark overlay applied automatically on Free tier exports.
  - Thumbnail extracted at highest-sharpness/face frame within first 3 seconds of clip.
