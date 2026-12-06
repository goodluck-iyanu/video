# Project Architecture — ClipForge Dev

## 1. High-Level Topology

The platform is designed as a **two-plane modular monorepo** separating interactive web traffic from CPU/GPU/I/O-intensive media processing:

1. **Frontend Web App (`apps/web`):** Next.js (App Router, React, TypeScript, Tailwind CSS) serving the public marketing/legal site, authenticated creator dashboard, Studio editing workspace, and RBAC-protected Admin portal.
2. **Backend Control Plane (`apps/api`):** FastAPI (Python) REST + SSE service responsible for JWT validation, RBAC, project/clip CRUD, atomic credit ledger transactions, R2 presigned upload/download orchestration, Paystack payment verification/webhooks, and job dispatching.
3. **Background Processing Workers (`apps/worker`):** Dramatiq worker pools backed by Redis across dedicated queues:
   - `ingest`: Media validation (`ffprobe`), proxy transcoding, WAV audio extraction, authorized cloud/URL import.
   - `analyze`: `Silero VAD`, `PySceneDetect`, speech transcription (`faster-whisper` / Gemini / OpenAI), two-pass Gemini multimodal clip discovery & scoring.
   - `render`: `MediaPipe` face/speaker tracking, smooth crop solver, `.ass` animated subtitle compilation, FFmpeg audio normalization/ducking & MP4 export, thumbnail generation.
4. **Data & Storage Layer:**
   - **PostgreSQL (Supabase):** Primary relational store + Auth + Row-Level Security (RLS).
   - **Cloudflare R2:** S3-compatible object storage with zero egress fees for temporary uploads, originals, lightweight analysis proxies, rendered exports, brand assets, and thumbnails.
   - **Redis:** Job broker, progress pub/sub (relayed via FastAPI SSE), and API rate-limit store.

## 2. Core Data Flows

### A. Direct Upload & Ingestion
1. User attests copyright/ownership in UI -> `POST /api/v1/projects/{id}/uploads/init`.
2. FastAPI validates plan/storage quota and file constraints -> returns R2 presigned multipart upload URLs + `video_id`.
3. Browser uploads directly to R2 `temp-uploads/` with progress, pause/retry, and abort support.
4. Browser calls `POST /api/v1/videos/{id}/complete` -> FastAPI enqueues `ingest` job.
5. Ingest worker verifies magic bytes + `ffprobe` metadata, moves object to `originals/`, builds 480p proxy + 16kHz mono WAV, records `video_metadata`.

### B. Two-Pass AI Analysis & Highlight Selection
1. User selects duration preset (15s/30s/45s/60s/90s/custom), editing style, and target platforms -> `POST /api/v1/videos/{id}/analyze`.
2. FastAPI estimates credit cost, atomically reserves credits (`credit_balances.reserved_credits`), and enqueues `analyze` job.
3. Worker extracts speech regions (`Silero VAD`), shot boundaries (`PySceneDetect`), and word-level transcript.
4. Worker uploads proxy once to Gemini Files API (`media_resolution="low"` Pass 1 across 10–15 min chunks with 60s overlap -> `media_resolution="medium"` Pass 2 via `start_offset`/`end_offset` for candidate verification).
5. Worker validates Pydantic JSON output against real media duration, deduplicates overlapping candidates, inserts `clip_candidates`, and deletes the Gemini Files API asset.

### C. Deterministic Editing & Rendering
1. User adjusts trims, transcript words, subtitle style, aspect ratio, manual crop, audio ducking, or brand kit in Studio (`PATCH /api/v1/clips/{id}` autosaved).
2. User clicks Render -> FastAPI verifies/reserves render credits -> enqueues `render` job.
3. Worker computes crop trajectory (`MediaPipe` + smoothing or manual keyframes), compiles `.ass` captions, builds deterministic FFmpeg filtergraph (`scale`/`crop`, `loudnorm`, `sidechaincompress`, `ass`, H.264/H.265), writes MP4 + JPEG thumbnail to R2 `exports/`, commits credits (or refunds on terminal failure), and pushes completion event over SSE + email/in-app notification.

## 3. Repository Layout

```text
/
├── apps/
│   ├── web/                 # Next.js App Router frontend
│   └── api/                 # FastAPI app, domain modules, Alembic, Dramatiq workers
├── packages/                # Shared OpenAPI types / schemas (generated)
├── infra/
│   ├── docker/              # Dockerfiles (api, worker, web)
│   └── supabase/            # RLS policies, SQL triggers, seed scripts
├── tests/                   # Cross-service integration & media fixture tests
├── docker-compose.yml
└── *.md                     # Stage documentation
```
