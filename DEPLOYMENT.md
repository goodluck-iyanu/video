# Deployment & Infrastructure Guide — ClipForge Dev

## 1. Core Hosting Stack (Supabase + GitHub + Vercel)
- **Database & Auth — Supabase Only (No self-hosted Postgres):**
  - Supabase PostgreSQL hosts all 30 relational tables, Alembic migrations, daily PITR backups, and Row-Level Security (`infra/supabase/0002_rls_and_seed.sql`).
  - Supabase Auth handles signup, login, OAuth, and admin MFA (`aal2`).
- **Source Control & CI/CD — GitHub:**
  - `main` and `dev` branches hosted on GitHub with automated checks in `.github/workflows/ci.yml` (`ruff`, `pytest`, `tsc --noEmit`, `next build`).
- **Frontend Web App — Vercel:**
  - Connect your GitHub repository in Vercel with **Root Directory** set to `apps/web` (configured via `apps/web/vercel.json`).
  - Set Vercel Environment Variables:
    - `NEXT_PUBLIC_API_URL` (your deployed FastAPI base URL, e.g. `https://api.yourdomain.com/api/v1`)
    - `NEXT_PUBLIC_SUPABASE_URL`
    - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- **Backend API & FFmpeg Workers (Container Host connected to Supabase):**
  - Because FFmpeg video transcoding, MediaPipe reframing, and long-running `google-genai` video analysis exceed Vercel Serverless execution limits, run `infra/docker/api.Dockerfile` and `infra/docker/worker.Dockerfile` on a container platform (e.g., Railway, Fly.io, or Render) with Managed Redis (e.g., Upstash) and Cloudflare R2, pointing `DATABASE_URL` directly to Supabase.

## 2. Health Checks, Backups & Recovery
- `GET /api/v1/health` (liveness) and `GET /api/v1/health/ready` (Supabase DB readiness).
- **Backups:** Handled by Supabase daily backups / PITR (plus optional `infra/scripts/backup_db.sh` logical dump against Supabase).
- **Object Storage Lifecycle:** Cloudflare R2 (`temp-uploads/` 24h TTL, `proxies/` 7d TTL, `exports/` plan-based TTL).

## 3. Deployment Steps
1. Push repository to **GitHub** (`main` and `dev`).
2. Create **Supabase** project, put `DATABASE_URL` & Auth keys in `.env`, run `alembic upgrade head`, and execute `infra/supabase/0002_rls_and_seed.sql` in Supabase SQL Editor.
3. Import GitHub repo into **Vercel** (`Root Directory: apps/web`), set `NEXT_PUBLIC_*` variables, and deploy.
4. Deploy `api` and `worker` containers with your `.env` pointing to **Supabase**, **Upstash/Redis**, **Cloudflare R2**, **Gemini**, and **Paystack**.
