# ClipForge Dev (Hoberg Digital Agency)

Commercial AI video editing, short-form content generation, and creator productivity SaaS.

> **Note:** `ClipForge Dev` is a temporary internal development identity until final branding and domain details are confirmed.

## Repository Structure
- `apps/web` — Next.js App Router, React, TypeScript, Tailwind CSS frontend
- `apps/api` — FastAPI backend API, SQLAlchemy models, Alembic migrations, Dramatiq workers
- `infra/docker` — Dockerfiles for API, worker, and web
- `infra/supabase` — PostgreSQL Row-Level Security (RLS) policies
- `*.md` — Architecture, security, AI integration, video pipeline, testing, and cost specifications

## Quick Start (Local)
1. Copy `.env.example` to `.env` and populate credentials.
2. With Docker: `docker compose up --build`
3. Without Docker (Backend):
   ```powershell
   cd apps\api
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
   ```
4. Without Docker (Frontend):
   ```powershell
   cd apps\web
   npm run dev
   ```
