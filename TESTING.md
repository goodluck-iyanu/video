# Testing Strategy & Verification Plan — ClipForge Dev

No feature is marked complete until tested and verified after its final edit.

## 1. Test Layers
- **Unit Tests (`pytest` / `vitest`):**
  - Credit ledger atomicity, idempotency keys, overdraft prevention, reservation/refund flows.
  - AI structured JSON schema validation, timestamp clamping, overlap deduplication, prompt-injection delimiter escaping.
  - `.ass` subtitle generation (escaping, line wrapping, word karaoke timing, Unicode characters).
  - Reframing camera smoother (dead-zone, velocity clamping, fallback bounds).
  - SSRF URL validator & file magic-byte validator.
- **API & Database Integration Tests:**
  - FastAPI `TestClient`/`AsyncClient` against PostgreSQL & Redis.
  - Auth JWT validation, RBAC enforcement, admin MFA guard, RLS cross-tenant isolation tests.
  - Paystack webhook HMAC signature verification (valid/invalid/replay) + mock HTTP server verification.
- **Media & FFmpeg Pipeline Tests:**
  - Synthetic royalty-free test videos generated via FFmpeg `testsrc` + `sine` audio across `16:9`, `9:16`, `1:1`, `720p`, `1080p`, silence gaps, and multi-language subtitle strings (`English`, `French`, `Yoruba`/`Unicode` diacritics).
  - Verify rendered output streams via `ffprobe` (duration tolerance, resolution, codec `h264`/`h265`, non-empty audio, thumbnail creation).
- **Frontend & E2E Tests (Playwright):**
  - Marketing pages, pricing dynamic fetch, auth flow, project creation, studio trim/subtitle edit, mock upload/render status polling, responsive mobile viewport checks.
- **Performance & Overload Tests:**
  - Concurrent upload init burst, queue backlog simulation, worker concurrency limits (`MAX_CONCURRENT_RENDERS`), memory ceiling enforcement.
