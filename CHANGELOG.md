# Changelog — ClipForge Dev

## [0.1.0-stage1] - 2026-12-06
### Added
- Completed Stage 1 environment inspection and technical research.
- Initialized Git repository (`main` and `dev` branches) and `.gitignore`.
- Created all 14 project management and architectural specification files (`PROJECT_STATUS.md`, `PROJECT_ARCHITECTURE.md`, `TECH_STACK.md`, `DATABASE_SCHEMA.md`, `API_DOCUMENTATION.md`, `AI_INTEGRATION.md`, `VIDEO_PROCESSING.md`, `SECURITY.md`, `DEPLOYMENT.md`, `ENVIRONMENT_VARIABLES.md`, `TESTING.md`, `COST_ESTIMATES.md`, `KNOWN_ISSUES.md`, `CHANGELOG.md`).

## [0.2.0-stage2] - 2026-12-06
### Added
- Scaffolded monorepo (`apps/api`, `apps/web`, `infra/docker`, `infra/supabase`, `.env.example`, `docker-compose.yml`, `README.md`).
- Implemented all 30 SQLAlchemy models, Alembic initial migration (`8ade80c2a38e_initial_schema.py`), Supabase RLS SQL (`0002_rls_and_seed.sql`), and pricing/AI model seeding.
- Implemented FastAPI `/api/v1/health`, `/api/v1/health/ready`, and `/api/v1/plans`, plus Next.js design tokens and UI primitives.
- Verified Alembic upgrade/downgrade, `pytest` (2 passed), `ruff check`, `tsc --noEmit`, and `next build`.

## [0.3.0-stage3] - 2026-12-06
### Added
- Backend auth sync + dev JWT issuer, `/me` profile/credits/plan summary, Project CRUD (search, folder filter, duplicate, soft delete, tenant isolation), notifications, support tickets, and copyright reporting.
- Frontend public marketing & legal pages (`/`, `/features`, `/how-it-works`, `/pricing`, `/use-cases`, `/about`, `/contact`, `/help`, `/legal/*`, `/login`, `/register`) and authenticated dashboard (`/dashboard`, `/dashboard/projects`, `/dashboard/clips`, `/dashboard/brand-kits`, `/dashboard/billing`, `/dashboard/settings`, `/dashboard/help`).
- Verified `pytest` (5/5 passed), `ruff check`, `tsc --noEmit`, and `next build` (24 routes).

## [0.4.0-stage4] - 2026-12-06
### Added
- Object storage service (`StorageService`) supporting Cloudflare R2 presigned URLs + local disk fallback for offline/dev testing.
- Media validation (extension, size, ISO-BMFF/EBML magic bytes), SSRF-hardened URL classifier (`classify_import_url`), `ffprobe` wrapper, and extensible cloud/social `PROVIDER_REGISTRY` with Fernet-encrypted OAuth token persistence.
- Frontend `VideoImporter` component with drag-and-drop, progress bar, cancel/retry, rights attestation, and URL import.
- Verified `pytest` (8/8 passed), `ruff check`, `tsc --noEmit`, and `next build`.

## [0.5.0-stage5] - 2026-12-06
### Added
- Provider-agnostic AI interfaces (`VideoIntelligenceProvider`, `TranscriptionProvider`, `CopywritingProvider`) and dynamic DB-backed model registry (`ai_models`).
- Official `google-genai` Gemini provider (`GeminiProvider`) using Interactions API + Files API (`start_offset`/`end_offset`, `media_resolution`, guaranteed `files.delete` cleanup) with configurable `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-3.5-transcribe`, and `gemini-4-carbon`.
- Optional `OpenAIProvider` (`gpt-4o-transcribe`, GPT metadata), prompt-injection delimiter isolation (`prompt_guard.py`), and Pydantic validation + IoU deduplication (`schemas.py`).
- Verified `pytest` (12/12 passed) and `ruff check`.

## [0.6.0-stage6] - 2026-12-06
### Added
- Chunked long-video timeline planner (`plan_analysis_chunks` with 60s overlap), duration preset bounds, and transparent upfront credit estimator.
- Optional `Silero VAD`, `PySceneDetect`, and `faster-whisper` signal extractors, plus `run_video_analysis_pipeline` with atomic credit reserve/commit/release.
- Transcript segment retrieval & pre-render user edit API (`PATCH /transcripts/{id}/segments/{seg_id}`) and ranked candidate listing.
- Verified `pytest` (14/14 passed) and `ruff check`.

## [0.7.0-stage7-9] - 2026-12-06
### Added
- 9 creative editing style presets (`styles.py`), MediaPipe/EMA-smoothed speaker reframing (`reframing.py`), Unicode-safe `.ass` word/karaoke subtitle generator (`subtitles.py`), and deterministic FFmpeg render + thumbnail command builder (`rendering.py`).
- Dramatiq worker actors (`app/workers/tasks.py`) and Studio/Export/BrandKit/Storage API (`app/api/v1/studio.py`) with SSE job events and automatic credit reservation/release.
- Interactive Studio editing workspace (`/studio/[id]`), Brand Kits manager (`/dashboard/brand-kits`), and Exports/Downloads library (`/dashboard/clips`).
- Verified `pytest` (18/18 passed), `ruff check`, `tsc --noEmit`, and `next build` (all 25 routes).

## [0.8.0-stage10-11] - 2026-12-06
### Added
- Modular `PaymentProvider` + `PaystackProvider`, server-side verification (`GET /payments/verify/{reference}`), HMAC-SHA512 webhook handler (`POST /webhooks/paystack`), credit packs, and `/dashboard/billing` UI.
- RBAC-protected Admin Portal API (`app/api/v1/admin.py`) and `/admin` UI with metrics, AI model switching, plan updates, credit adjustments with mandatory reasons, and immutable `AuditLog` entries.
- Verified `pytest` (20/20 passed), `ruff check`, `tsc --noEmit`, and `next build` (all 26 routes).

## [1.0.0-stage12-15] - 2026-12-06
### Added
- Security headers middleware and sliding-window rate limiter (`app/core/rate_limit.py`, `app/main.py`).
- GitHub Actions CI workflow (`.github/workflows/ci.yml`) and PostgreSQL backup script (`infra/scripts/backup_db.sh`).
- Stage 12–13 security, production guard, rate-limit, and credit concurrency tests (`tests/test_stage12_13_security_e2e.py`).
- Completed Stage 15 Launch Readiness Audit in `PROJECT_STATUS.md` (24/24 `pytest` passing, `ruff` clean, `tsc` + `next build` passing across 26 routes).

## [1.0.1-supabase] - 2026-12-06
### Added
- Full Supabase PostgreSQL pooler/SSL normalization (`prepare_async_db_config` + `alembic/env.py`).
- Supabase Auth JWKS (`ES256`/`RS256`) + `HS256` JWT verification in `security.py`.
- Complete 30-table RLS coverage in `infra/supabase/0002_rls_and_seed.sql`.
- Frontend `@supabase/supabase-js` client (`src/lib/supabase.ts`), live `signInWithPassword`/`signUp` + `/auth/sync` flow, and [SUPABASE_SETUP.md](SUPABASE_SETUP.md).
- Verified `pytest` (26/26 passed), `ruff` clean, `tsc --noEmit`, and `next build` (all 26 routes).
