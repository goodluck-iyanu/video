# Technology Stack & Evaluations — ClipForge Dev

## 1. Selected Stack

| Layer | Choice | Rationale & Proposed Adjustments |
| :--- | :--- | :--- |
| **Frontend** | Next.js (App Router), React, TypeScript, Tailwind CSS, Radix UI / shadcn/ui | Strong SSR/SEO for public marketing pages, clean TypeScript DX, accessible primitives (keyboard + ARIA), responsive dark/light design tokens. |
| **Backend API** | Python 3.12 (containerized), FastAPI, Pydantic v2, SQLAlchemy 2.0 (async), Alembic | Unified language with AI/video ecosystem; strict Pydantic validation for untrusted AI JSON and media metadata. *Adjustment:* Pin Python 3.12 in containers rather than host Python 3.14.7 for ML wheel stability. |
| **Job Queue** | Redis + **Dramatiq** | *Proposed refinement over Celery:* Simpler operational model, predictable retries/timeouts, clean middleware for concurrency & rate limits. |
| **Database & Auth** | PostgreSQL + Supabase (Auth, RLS, PITR backups) | Native PostgreSQL ACID transactions for credit ledger + Row-Level Security + built-in Auth/MFA. |
| **Object Storage** | Cloudflare R2 (S3 API via `boto3`) | Zero egress fees are decisive for a video SaaS serving frequent previews and MP4 exports. |
| **Primary AI** | Google Gemini API via `google-genai` (`>=2.30.1`) | Official Interactions API & Files API; `gemini-3.8-flash` (primary multimodal), `gemini-3.5-flash-lite` (cheap text tasks), `gemini-3.5-transcribe` (cloud STT), `gemini-4-carbon` (optional escalation). |
| **Optional AI** | OpenAI SDK (`gpt-4o-transcribe`, GPT text models) | Prevents single-vendor dependency via abstract `AIProvider` interface. |
| **Media & Local AI** | FFmpeg, `PySceneDetect`, `MediaPipe`, `Silero VAD`, `faster-whisper`, optional `pyannote-audio`, `yt-dlp` (restricted) | Deterministic rendering via FFmpeg; zero-per-minute word alignment & VAD locally. |
| **Payments** | Paystack API + modular `PaymentProvider` interface | Native Nigerian Naira (`NGN`) + international card support, webhook HMAC verification, extensible to Stripe/Flutterwave later. |
| **Observability** | Sentry + structured JSON logs (`structlog`) + Prometheus/OpenTelemetry metrics | Traces API latency, worker memory/CPU duration, AI token spend, and failure rates. |

## 2. Open-Source Dependency Audit

| Package | License | Commercial Use | Maintenance | Decision |
| :--- | :--- | :--- | :--- | :--- |
| `FFmpeg` | LGPL v2.1+ / GPL v2+ (with x264/x265) | Permitted for server-side SaaS | Active | **Include** as isolated CLI subprocess; never distribute GPL binaries statically linked to proprietary code. |
| `PySceneDetect` | BSD 3-Clause | Permitted | Active (`v0.7.x`) | **Include** for shot boundary detection. |
| `MediaPipe` | Apache 2.0 | Permitted (keep notice) | Active | **Include** for face detection & speaker framing. |
| `Silero VAD` | MIT | Permitted | Active (`v6.x`) | **Include** for speech/silence segmentation. |
| `faster-whisper` | MIT | Permitted | Active | **Include** for word-level timestamps & local STT. |
| `WhisperX` | BSD 2-Clause (code) | Permitted (check HF model terms) | Active | **Optional plugin** for phoneme alignment; isolate gated HF deps. |
| `pyannote-audio` | MIT (code) / Gated HF Weights | Requires HF license acceptance | Active (`4.x`) | **Optional GPU plugin**; not required for core MVP. |
| `yt-dlp` | Unlicense | Permitted | Active (`2026.08.19`) | **Strictly scoped** to creator-authorized / direct permitted URLs & metadata; DRM/ToS bypass forbidden. |
