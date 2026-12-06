# Deployment & Infrastructure Guide — ClipForge Dev

## 1. Environments
- **Development (`local`):** Docker Compose (`web`, `api`, `worker-ingest`, `worker-analyze`, `worker-render`, `redis`, local `postgres` or Supabase dev project) + `.env.local` / `.env`.
- **Testing (`ci`):** GitHub Actions ephemeral Postgres + Redis + mocked AI/Paystack HTTP layers + synthetic FFmpeg test media fixtures.
- **Production (`prod`):**
  - `apps/web`: Vercel or containerized Next.js standalone behind Cloudflare CDN.
  - `apps/api`: Managed container platform (Fly.io / Railway / AWS ECS Fargate) with auto-scaling HTTPS ingress.
  - `apps/worker`: Dedicated high-CPU (and optional GPU) container instances scaled on Redis queue depth (`ingest`, `analyze`, `render`).
  - **Database:** Supabase Pro (automated daily backups + Point-in-Time Recovery).
  - **Object Storage:** Cloudflare R2 with automated lifecycle expiration rules (`temp-uploads/` 24h, `proxies/` 7d, `exports/` plan-based TTL).

## 2. Health Checks, Backups & Recovery
- `GET /api/v1/health` (liveness) and `GET /api/v1/health/ready` (Postgres + Redis check).
- Worker heartbeat keys in Redis monitored by admin `/admin/overview` and alerting rules.
- **Backup & Recovery:** Daily Supabase PITR snapshots; R2 object versioning on `brand_kits/` assets; idempotent job recovery on worker crash (jobs exceeding visibility timeout return to queue or release reserved credits safely).

## 3. CI/CD Pipeline (Planned for Stage 14)
1. Lint & Typecheck (`ruff`, `mypy`, `eslint`, `tsc --noEmit`).
2. Backend unit & integration tests (`pytest` against Postgres + Redis).
3. Frontend unit & build verification (`npm test`, `npm run build`).
4. Container build & vulnerability scan -> deploy staging -> smoke check -> promote production.
