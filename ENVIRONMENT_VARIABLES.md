# Environment Variables Reference — ClipForge Dev

Never commit real `.env` files or secrets to Git. Copy `.env.example` to `.env` for local development.

## Application & Database
- `APP_ENV` (`development` | `staging` | `production`)
- `APP_NAME` (`ClipForge Dev` — temporary dev identity)
- `APP_SECRET_KEY` (32+ byte random secret for internal signing/encryption)
- `API_BASE_URL` (e.g. `http://localhost:8000`)
- `WEB_BASE_URL` (e.g. `http://localhost:3000`)
- `DATABASE_URL` (`postgresql+asyncpg://...`)
- `REDIS_URL` (`redis://localhost:6379/0`)

## Supabase Auth
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_JWT_SECRET`

## AI Providers (Configurable Models)
- `GEMINI_API_KEY`
- `GEMINI_ANALYSIS_MODEL` (default: `gemini-3.8-flash`)
- `GEMINI_LITE_MODEL` (default: `gemini-3.5-flash-lite`)
- `GEMINI_TRANSCRIBE_MODEL` (default: `gemini-3.5-transcribe`)
- `GEMINI_ESCALATION_MODEL` (default: `gemini-4-carbon`)
- `OPENAI_API_KEY` (optional)
- `OPENAI_TRANSCRIBE_MODEL` (default: `gpt-4o-transcribe`)
- `OPENAI_TEXT_MODEL` (default: `gpt-4o-mini`)
- `DEFAULT_TRANSCRIPTION_PROVIDER` (`faster_whisper` | `gemini` | `openai`)
- `WHISPER_MODEL_SIZE` (`small` | `medium` | `large-v3`)

## Object Storage (Cloudflare R2)
- `R2_ACCOUNT_ID`
- `R2_ENDPOINT_URL` (`https://<account_id>.r2.cloudflarestorage.com`)
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET_NAME`

## Payments (Paystack)
- `PAYSTACK_PUBLIC_KEY`
- `PAYSTACK_SECRET_KEY`
- `PAYSTACK_WEBHOOK_SECRET` (usually matches `PAYSTACK_SECRET_KEY` for HMAC-SHA512)
- `DEFAULT_CURRENCY` (`NGN`)

## Monitoring & Notifications
- `SENTRY_DSN` (optional in local dev)
- `RESEND_API_KEY` (or SMTP config)
- `EMAIL_FROM`

## Optional Cloud / Social OAuth Integrations
- `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` (Drive / YouTube)
- `DROPBOX_APP_KEY`, `DROPBOX_APP_SECRET`
- `ONEDRIVE_CLIENT_ID`, `ONEDRIVE_CLIENT_SECRET`
- `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`
- `META_APP_ID`, `META_APP_SECRET`
- `HF_TOKEN` (optional for gated `pyannote-audio`)
