# Operating Cost & Unit Economics Estimates — ClipForge Dev

All external rates below reflect official documentation verified on 2026-12-06. Estimates will be calibrated against real telemetry in `api_usage` and `rendering_jobs.cost_metrics_jsonb`.

## 1. Provider Unit Rates
- **Google Gemini (`gemini-3.8-flash`):**
  - Promo (through Dec 31, 2026): \$0.75 / 1M input tokens, \$3.75 / 1M output tokens, \$0.075 / 1M cached input.
  - Standard (effective Jan 1, 2027): \$1.50 / 1M input tokens, \$7.50 / 1M output tokens.
  - Video tokenization: ~100 tokens/sec at `low` media resolution; ~300 tokens/sec at `high` media resolution.
- **Google Gemini (`gemini-3.5-flash-lite`):** \$0.30 / 1M input, \$2.50 / 1M output.
- **OpenAI (`gpt-4o-transcribe`, optional):** ~\$0.006 / minute of audio (\$2.50 / 1M input, \$10.00 / 1M output).
- **Cloudflare R2:** \$0.015 / GB-month storage (10 GB/mo free), **\$0.00 egress**, \$4.50 / 1M Class A ops, \$0.36 / 1M Class B ops.
- **Paystack Nigeria:** 1.5% + ₦100 per local transaction (₦100 waived < ₦2,500; capped at ₦2,000); 3.9% + ₦100 international cards.

## 2. Estimated COGS per 30-Minute Source Video (5 × 60s 1080p Clips)

| Cost Component | Promo / Local Whisper (2026) | 2027 Standard / Cloud STT |
| :--- | :---: | :---: |
| **Gemini Pass 1** (30m @ low res ~180k + 10k text in; 4k out) | \$0.16 | \$0.32 |
| **Gemini Pass 2** (5m @ high res ~90k in; 3k out) | \$0.08 | \$0.16 |
| **Transcription** (30m `faster-whisper` compute vs `gpt-4o-transcribe`) | \$0.02 | \$0.18 |
| **Worker Compute** (Ingest + 5 × 1080p FFmpeg renders) | \$0.05 | \$0.06 |
| **R2 Storage** (2.5 GB stored 30 days, zero egress) | \$0.04 | \$0.04 |
| **Total Estimated Direct Cost / Job** | **~\$0.35** | **~\$0.76** |
| **Estimated Cost / Finished Minute (5 mins exported)** | **~\$0.07 / min** | **~\$0.15 / min** |

## 3. Credit Pricing Alignment (Proposed Editable Baseline)
To maintain healthy SaaS gross margins (>65%) across NGN pricing tiers regardless of FX shifts:
- **Recommended Credit Formula:** `1 credit` per `1 minute` of source video analyzed + `1 credit` per rendered clip (`2 credits` per 4K clip).
- Example: A 10-minute video yielding 3 clips = `13 credits`; a 30-minute video yielding 5 clips = `35 credits`.
- **Proposed Initial Plans (Admin-editable in `pricing_plans`):**
  - **Free:** 5 credits/month, watermarked 720p exports.
  - **Starter (₦5,000/mo):** 20 credits (~₦250/credit).
  - **Creator (₦12,000/mo):** 60 credits (~₦200/credit).
  - **Professional (₦25,000/mo):** 150 credits (~₦167/credit).
