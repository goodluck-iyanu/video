# Supabase Setup Guide — ClipForge Dev

This project is pre-configured for **Supabase PostgreSQL + Supabase Auth (HS256 & JWKS ES256/RS256) + Row-Level Security (RLS)**.

## 1. Create / Open Your Supabase Project
From **Project Settings -> API** and **Project Settings -> Database** in Supabase:
1. Copy your **Project URL** -> `SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_URL`.
2. Copy your **anon public key** -> `SUPABASE_ANON_KEY` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Copy your **service_role key** (backend only, never expose to browser) -> `SUPABASE_SERVICE_ROLE_KEY`.
4. Copy your **JWT Secret** (Project Settings -> API -> JWT Settings) -> `SUPABASE_JWT_SECRET`.
5. Copy your **PostgreSQL Connection String**:
   - Use **Transaction Pooler (port `6543`)** or **Session/Direct (port `5432`)** for `DATABASE_URL` (`database.py` automatically configures `ssl="require"` and `statement_cache_size=0` for PgBouncer).
   - Use **Session/Direct (`5432`)** for `DATABASE_URL_SYNC` so Alembic migrations run cleanly.

## 2. Configure Environment Files
- Backend: copy `.env.example` to `.env` at the repo root (and/or `apps/api/.env`).
- Frontend: create `apps/web/.env.local` with:
  ```env
  NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
  NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
  NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
  ```

## 3. Run Database Migrations & Apply RLS Policies
From `apps/api`:
```powershell
.\.venv\Scripts\alembic.exe upgrade head
```
Then open the **Supabase Dashboard -> SQL Editor**, paste the contents of `infra/supabase/0002_rls_and_seed.sql`, and execute it. This enables RLS across all 30 tables.

## 4. Supabase Auth Settings
In **Authentication -> URL Configuration**:
- **Site URL:** `https://video-liard-ten.vercel.app` (your Vercel production URL).
- **Redirect URLs:**
  - `https://video-liard-ten.vercel.app/**`
  - `http://localhost:3000/**`

When `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set, `/register` sends `emailRedirectTo: "${origin}/auth/callback"` and `/auth/callback` exchanges the confirmation code, stores the session, and syncs the user via `POST /api/v1/auth/sync`.
