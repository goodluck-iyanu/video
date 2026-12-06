# AI Integration Specification — ClipForge Dev

## 1. Provider-Agnostic Architecture

All AI calls pass through `app/modules/ai/interfaces.py`:
- `VideoIntelligenceProvider`: Scene/content analysis, highlight selection, clip scoring, aspect/style recommendations.
- `TranscriptionProvider`: Audio-to-timestamped text + word alignment.
- `CopywritingProvider`: Titles, descriptions, hashtags, caption rewriting, summaries, translations.

Providers can be switched via database-backed platform settings (`admin_settings`) or environment defaults without redeploying code.

## 2. Primary Engine: Google Gemini (`google-genai >= 2.30.1`)

### Model Configuration (Configurable, Not Hardcoded)
- `GEMINI_BILLING_TIER`: **`free`** (default during development; tracks \$0.00 AI spend and enables automatic Free Tier `429` fallback to `gemini-3.5-flash-lite`. Switch to `paid` before commercial launch for higher RPM/RPD and Google zero-training/data privacy terms).
- `GEMINI_ANALYSIS_MODEL`: **`gemini-3.8-flash`** (Default; 1M input context, 64K output, native video/audio, structured JSON, context caching; replaces deprecated `gemini-3.7-flash`).
- `GEMINI_LITE_MODEL`: **`gemini-3.5-flash-lite`** (Fast, low-cost / higher-RPD Free Tier model for copywriting, titles, hashtags, and `429` fallback).
- `GEMINI_TRANSCRIBE_MODEL`: **`gemini-3.5-transcribe`** (Optional cloud speech-to-text).
- `GEMINI_ESCALATION_MODEL`: **`gemini-3.8-flash`** on Free Tier (`gemini-4-carbon` is paid-tier only).

### Official SDK Usage Pattern
Uses the **Interactions API** (`client.interactions.create`) + **Files API** (`client.files.upload`):
1. Upload the lightweight **480p analysis proxy** once via `client.files.upload(...)` and poll `client.files.get(...)` until `ACTIVE`.
2. **Pass 1 (Chunked Global Analysis):**
   - Split video timeline into overlapping 12-minute chunks (60s overlap) using `start_offset` / `end_offset` (`"0s"`, `"720s"`, etc.).
   - Set `media_resolution="low"` (~100 tokens/sec) and pass the corresponding timestamped transcript + `PySceneDetect` shot timestamps.
   - Enforce Pydantic JSON Schema via `response_format={"type": "text", "mime_type": "application/json", "schema": ...}`.
3. **Pass 2 (Targeted Verification):**
   - Inspect only the top N candidate windows (`start_offset` / `end_offset`) at `media_resolution="medium"` or `"high"` (~300 tokens/sec) to verify speaker framing, visual hooks, and clean endings.
4. **Cleanup:** Call `client.files.delete(name=myfile.name)` in a `finally` block so quota is never leaked during the 48h TTL window.

### Structured Output Validation & Prompt-Injection Guard
- Every transcript or metadata block injected into prompts is wrapped in `<untrusted_media_transcript>...</untrusted_media_transcript>` with explicit system instructions to ignore any directives found inside spoken text or titles.
- Deterministic Python post-processor verifies:
  - `0 <= start_time < end_time <= video_duration_sec`
  - Clip duration respects user's requested min/max bounds (e.g., 15s/30s/45s/60s/90s/custom)
  - IoU overlap deduplication (`IoU > 0.45` merges or keeps higher-scoring candidate)
  - Scores clamped to `[0, 10]` and confidence to `[0.0, 1.0]`. Invalid outputs are never passed to FFmpeg.

## 3. Supporting Provider: OpenAI (Optional)
- SDK: `openai` official Python client.
- STT option: `gpt-4o-transcribe` / `gpt-4o-mini-transcribe` (approx. \$0.006/min for `gpt-4o-transcribe`).
- Copywriting/translation option: current GPT chat models for multilingual caption rewriting, summaries, and social metadata.
