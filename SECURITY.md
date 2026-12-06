# Security & Compliance Architecture — ClipForge Dev

## 1. Authentication, Authorization & Isolation
- **Auth Provider:** Supabase Auth (bcrypt/argon2 password hashing, email verification, OAuth, TOTP MFA).
- **Backend Verification:** FastAPI validates Supabase JWT signatures (`HS256` / JWKS), expiration, and `users.status != 'suspended'`.
- **RBAC & Admin MFA:** Admin routes enforce `role IN ('admin', 'super_admin')` AND `aal == 'aal2'` (MFA verified) in production.
- **Row-Level Security (RLS):** Enabled on all tenant tables (`projects`, `videos`, `clips`, `brand_kits`, `credit_balances`, `payments`, `notifications`, etc.) so direct database queries cannot leak cross-tenant data.

## 2. Untrusted Media & AI Prompt Injection Defenses
- **Upload Validation:** Verify content length, MIME type, magic bytes, and `ffprobe` container/stream validity. Enforce max pixel dimensions (`<= 4096x2160` or `<= 8K` ceiling), max duration, and max file size per plan.
- **Sandboxed FFmpeg Execution:** Run `ffmpeg`/`ffprobe` with `shell=False`, explicit argument lists, dedicated ephemeral temp directories, process memory/CPU limits, and hard timeouts. Never interpolate unsanitized filenames or user text directly into filter strings—escape `.ass` paths and write subtitle files with sanitized UTF-8 text.
- **Prompt Injection Isolation:** Spoken audio transcripts, video titles, and filenames are treated as **untrusted data**, enclosed in `<untrusted_media_transcript>` XML delimiters with explicit system prompts forbidding instruction execution from media content. All AI JSON responses pass strict Pydantic validation and timestamp range checks before storage or rendering.

## 3. Network, API & Payment Security
- **SSRF Protection:** URL import validates DNS resolution before fetching, blocking loopback (`127.0.0.0/8`, `::1`), private RFC1918/ULA ranges, link-local (`169.254.0.0/16` cloud metadata), and non-HTTPS schemes.
- **Rate Limiting & Abuse Controls:** Redis sliding-window rate limits per IP and per `user_id` on auth, upload init, AI analysis triggers, and payment initialization.
- **Paystack Webhook & Payment Integrity:**
  - Verify `x-paystack-signature` using HMAC-SHA512 over raw request bytes with `PAYSTACK_SECRET_KEY`.
  - Confirm transaction status server-side via `GET https://api.paystack.co/transaction/verify/{reference}` (amount, currency, status) before crediting accounts.
  - Deduplicate events via `payment_webhooks.event_id` unique constraint. Never store card PAN/CVV or trust client payment success callbacks.
- **Secrets & Logs:** Secrets loaded via environment variables only; structured logs redact `Authorization`, `Cookie`, API keys, and signed URLs.

## 4. Copyright & Platform Compliance
- Mandatory per-video rights attestation (`rights_attested = true`, timestamp, IP) prior to upload/import.
- No DRM circumvention, no unauthorized scraping of TikTok/YouTube/Instagram/stock libraries.
- Published Terms of Service, Privacy Policy, Copyright/DMCA Policy, Takedown endpoint (`POST /api/v1/copyright/report`), and repeat-infringer account suspension workflow.
