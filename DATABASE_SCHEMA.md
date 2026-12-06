# Database Schema — ClipForge Dev

Engine: **PostgreSQL 16 (Supabase)** with **Row-Level Security (RLS)** enabled on all tenant-owned tables. All timestamps are `timestamptz` in UTC. Monetary values use integer minor units (`kobo` for `NGN`, `cents` for `USD`).

## Entity Groups & Tables (29 Tables)

### 1. Identity & Multi-Tenancy
- `users`: `id (uuid PK, FK -> auth.users)`, `email`, `role (user|moderator|admin|super_admin)`, `status (active|suspended|deleted)`, `suspended_reason`, `mfa_enforced (bool)`, `created_at`, `updated_at`
- `profiles`: `user_id (uuid PK FK)`, `display_name`, `avatar_key`, `timezone`, `locale`, `preferred_currency (char(3) default 'NGN')`, `marketing_opt_in (bool)`, `updated_at`
- `organizations`: `id (uuid PK)`, `name`, `slug (unique)`, `owner_id (FK users)`, `white_label_enabled (bool)`, `white_label_config (jsonb)`, `created_at`
- `teams`: `id (uuid PK)`, `organization_id (FK organizations)`, `name`, `created_at`
- `team_memberships`: `id (uuid PK)`, `team_id (FK teams)`, `user_id (FK users)`, `role (owner|admin|editor|viewer)`, `created_at`, `UNIQUE(team_id, user_id)`

### 2. Projects, Media & Storage
- `projects`: `id (uuid PK)`, `owner_id (FK users)`, `organization_id (FK organizations nullable)`, `folder_name`, `title`, `description`, `status (draft|uploading|processing|ready|failed|archived)`, `deleted_at`, `created_at`, `updated_at`
- `videos`: `id (uuid PK)`, `project_id (FK projects)`, `owner_id (FK users)`, `source_type (upload|url|gdrive|dropbox|onedrive|youtube|tiktok|instagram)`, `source_url`, `original_filename`, `rights_attested (bool)`, `rights_attested_at`, `rights_ip`, `status (pending_upload|uploaded|probing|ready|failed|deleted)`, `original_storage_key`, `proxy_storage_key`, `audio_storage_key`, `error_message`, `created_at`
- `video_metadata`: `video_id (uuid PK FK)`, `duration_sec (numeric(10,3))`, `width`, `height`, `fps (numeric(7,3))`, `video_codec`, `audio_codec`, `sample_rate`, `channels`, `bitrate_bps`, `size_bytes (bigint)`, `scene_cuts_jsonb`, `vad_segments_jsonb`
- `storage_records`: `id (uuid PK)`, `owner_id (FK users)`, `video_id (FK videos nullable)`, `bucket`, `object_key (unique)`, `kind (temp|original|proxy|audio|export|thumbnail|brand_asset)`, `size_bytes (bigint)`, `checksum_sha256`, `expires_at`, `deleted_at`, `created_at`

### 3. Transcription & AI Understanding
- `transcripts`: `id (uuid PK)`, `video_id (FK videos)`, `provider (faster_whisper|gemini|openai)`, `model`, `language`, `has_word_timestamps (bool)`, `status`, `created_at`
- `transcript_segments`: `id (uuid PK)`, `transcript_id (FK transcripts)`, `segment_index (int)`, `speaker_label`, `start_ms (int)`, `end_ms (int)`, `text`, `words_jsonb`, `is_user_edited (bool)`, `CHECK(end_ms > start_ms)`
- `ai_analyses`: `id (uuid PK)`, `video_id (FK videos)`, `provider`, `model`, `prompt_version`, `target_duration_preset`, `editing_style`, `status (queued|running|completed|failed)`, `token_usage_jsonb`, `estimated_cost_usd (numeric(10,6))`, `validated_output_jsonb`, `error_message`, `created_at`, `completed_at`
- `clip_candidates`: `id (uuid PK)`, `analysis_id (FK ai_analyses)`, `video_id (FK videos)`, `start_ms (int)`, `end_ms (int)`, `title`, `topic`, `description`, `reason`, `scores_jsonb`, `composite_score (numeric(5,2))`, `suggested_aspect_ratio`, `suggested_caption_style`, `confidence (numeric(4,3))`, `is_duplicate (bool)`, `created_at`

### 4. Editing, Brand Kits & Rendering
- `brand_kits`: `id (uuid PK)`, `owner_id (FK users)`, `organization_id (FK organizations nullable)`, `name`, `logo_key`, `colors_jsonb`, `font_family`, `subtitle_preset_jsonb`, `intro_key`, `outro_key`, `watermark_jsonb`, `default_export_jsonb`, `created_at`, `updated_at`
- `clips`: `id (uuid PK)`, `project_id (FK projects)`, `video_id (FK videos)`, `candidate_id (FK clip_candidates nullable)`, `owner_id (FK users)`, `title`, `start_ms (int)`, `end_ms (int)`, `aspect_ratio (9:16|16:9|1:1)`, `editing_style`, `status (draft|rendering|rendered|failed)`, `created_at`, `updated_at`
- `editing_instructions`: `id (uuid PK)`, `clip_id (FK clips)`, `version (int)`, `brand_kit_id (FK brand_kits nullable)`, `crop_mode (auto|manual)`, `crop_keyframes_jsonb`, `subtitle_style_jsonb`, `audio_settings_jsonb`, `broll_assets_jsonb`, `effects_jsonb`, `updated_at`, `UNIQUE(clip_id, version)`
- `rendering_jobs`: `id (uuid PK)`, `clip_id (FK clips)`, `owner_id (FK users)`, `job_type (preview|export)`, `queue_job_id`, `worker_id`, `status (queued|running|completed|failed|cancelled)`, `progress_pct (int)`, `export_preset`, `ffmpeg_exit_code`, `error_message`, `processing_ms`, `cost_metrics_jsonb`, `created_at`, `started_at`, `completed_at`
- `exported_files`: `id (uuid PK)`, `rendering_job_id (FK rendering_jobs)`, `clip_id (FK clips)`, `owner_id (FK users)`, `storage_key`, `thumbnail_key`, `format (mp4)`, `codec (h264|h265)`, `resolution (720p|1080p|4k)`, `aspect_ratio`, `size_bytes (bigint)`, `duration_ms (int)`, `watermarked (bool)`, `download_count (int)`, `expires_at`, `created_at`

### 5. Credits, Pricing & Paystack Monetisation
- `pricing_plans`: `id (uuid PK)`, `code (unique: free|starter|creator|pro)`, `name`, `currency (char(3))`, `price_monthly_minor (bigint)`, `price_annual_minor (bigint)`, `monthly_credits (int)`, `max_upload_mb (int)`, `max_duration_sec (int)`, `watermark_required (bool)`, `features_jsonb`, `paystack_plan_code_monthly`, `paystack_plan_code_annual`, `is_active (bool)`, `updated_at`
- `subscriptions`: `id (uuid PK)`, `user_id (FK users)`, `organization_id (FK organizations nullable)`, `plan_id (FK pricing_plans)`, `provider (paystack)`, `provider_subscription_code`, `provider_customer_code`, `billing_cycle (monthly|annual)`, `status (active|past_due|cancelled|expired)`, `current_period_start`, `current_period_end`, `cancel_at_period_end (bool)`, `created_at`, `updated_at`
- `credit_balances`: `owner_id (uuid PK FK users)`, `available_credits (int >= 0)`, `reserved_credits (int >= 0)`, `updated_at`
- `credit_transactions`: `id (uuid PK)`, `owner_id (FK users)`, `delta (int)`, `balance_after (int)`, `tx_type (grant|reserve|commit|release|topup|refund|admin_adjust|expire)`, `idempotency_key (text unique)`, `reference_type`, `reference_id (uuid)`, `reason`, `actor_id (uuid nullable)`, `created_at`
- `payments`: `id (uuid PK)`, `user_id (FK users)`, `provider (paystack)`, `reference (text unique)`, `amount_minor (bigint)`, `currency (char(3))`, `purpose (subscription|credit_topup)`, `status (pending|success|failed|refunded)`, `plan_id (FK pricing_plans nullable)`, `credits_purchased (int nullable)`, `receipt_url`, `metadata_jsonb`, `verified_at`, `created_at`
- `payment_webhooks`: `id (uuid PK)`, `provider`, `event_id (text unique)`, `event_type`, `signature_valid (bool)`, `payload_jsonb`, `processing_status`, `error_message`, `received_at`, `processed_at`

### 6. Integrations, Telemetry, Support & Audit
- `connected_accounts`: `id (uuid PK)`, `user_id (FK users)`, `provider (tiktok|youtube|instagram|gdrive|dropbox|onedrive)`, `external_account_id`, `display_label`, `encrypted_access_token`, `encrypted_refresh_token`, `scopes_jsonb`, `expires_at`, `created_at`
- `api_usage`: `id (uuid PK)`, `user_id (FK users)`, `video_id (uuid nullable)`, `job_id (uuid nullable)`, `provider`, `model`, `operation`, `input_tokens (int)`, `output_tokens (int)`, `cached_tokens (int)`, `audio_seconds (numeric)`, `estimated_cost_usd (numeric(10,6))`, `created_at`
- `notifications`: `id (uuid PK)`, `user_id (FK users)`, `event_type`, `title`, `body`, `channel (in_app|email)`, `metadata_jsonb`, `read_at`, `created_at`
- `support_tickets`: `id (uuid PK)`, `user_id (FK users)`, `project_id (uuid nullable)`, `clip_id (uuid nullable)`, `category (billing|clip_quality|subtitle_error|copyright|bug|other)`, `subject`, `description`, `status (open|in_progress|resolved|closed)`, `priority`, `created_at`, `updated_at`
- `audit_logs`: `id (uuid PK)`, `actor_id (uuid nullable)`, `actor_role`, `action`, `target_type`, `target_id`, `ip_address`, `user_agent`, `metadata_jsonb`, `created_at`

## Key Indexes & Constraints
- Composite indexes: `(owner_id, created_at DESC)` on `projects`, `credit_transactions`, `notifications`, `api_usage`.
- `(video_id, start_ms, end_ms)` on `clip_candidates` and `transcript_segments`.
- `UNIQUE(idempotency_key)` on `credit_transactions` and `UNIQUE(event_id)` on `payment_webhooks` prevent duplicate credit grants or double charges.
