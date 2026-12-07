import crypto from "crypto";
import { NextResponse } from "next/server";
import { analyzeYouTubeWithGemini, uploadSignedVideoToGeminiFiles } from "@/lib/gemini-analyze";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ videoId: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { videoId } = await params;
    const body = (await req.json()) as {
      target_duration_preset?: string;
      editing_style?: string;
      target_platform?: string;
    };

    const sb = getSupabaseAdmin();
    const { data: video } = await sb
      .from("videos")
      .select("id,project_id,source_type,source_url,original_filename,original_storage_key")
      .eq("id", videoId)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (!video) return NextResponse.json({ detail: "Video not found" }, { status: 404 });

    const { data: bal } = await sb
      .from("credit_balances")
      .select("available_credits,reserved_credits")
      .eq("owner_id", user.id)
      .maybeSingle();

    const available = bal?.available_credits ?? 0;
    if (available < 1) {
      return NextResponse.json({ detail: "Insufficient credits (minimum 1 credit required)" }, { status: 402 });
    }

    const durationPreset = body.target_duration_preset || "60s";
    const editingStyle = body.editing_style || "clean_professional";
    const targetPlatform = body.target_platform || "tiktok";
    const now = new Date().toISOString();
    const analysisId = crypto.randomUUID();
    const defaultModel = process.env.GEMINI_ANALYSIS_MODEL || "gemini-3.8-flash";

    let targetUri = video.source_url;
    let targetMimeType: string | undefined;

    if (video.source_type === "upload" && video.original_storage_key) {
      const { data: signed } = await sb.storage
        .from("videos")
        .createSignedUrl(video.original_storage_key, 1800);
      if (signed?.signedUrl) {
        const uploaded = await uploadSignedVideoToGeminiFiles({
          signedUrl: signed.signedUrl,
          filename: video.original_filename || "video.mp4",
        });
        targetUri = uploaded.fileUri;
        targetMimeType = uploaded.mimeType;
      }
    }

    if (targetUri && (video.source_type === "youtube" || targetMimeType)) {
      const result = await analyzeYouTubeWithGemini({
        youtubeUrl: targetUri,
        mimeType: targetMimeType,
        targetDurationPreset: durationPreset,
        editingStyle,
        targetPlatform,
      });

      const completedAt = new Date().toISOString();
      const { error: analysisErr } = await sb.from("ai_analyses").insert({
        id: analysisId,
        video_id: videoId,
        provider: "gemini",
        model: result.model,
        prompt_version: "yt-v1",
        target_duration_preset: durationPreset,
        editing_style: editingStyle,
        status: "completed",
        token_usage_jsonb: {
          input_tokens: result.inputTokens,
          output_tokens: result.outputTokens,
        },
        estimated_cost_usd: result.estimatedCostUsd,
        validated_output_jsonb: {
          summary: result.summary,
          candidates_count: result.candidates.length,
        },
        completed_at: completedAt,
        created_at: now,
        updated_at: completedAt,
      });
      if (analysisErr) throw new Error(analysisErr.message);

      if (result.transcriptSegments.length > 0) {
        const transcriptId = crypto.randomUUID();
        const { error: trErr } = await sb.from("transcripts").insert({
          id: transcriptId,
          video_id: videoId,
          provider: "gemini",
          model: result.model,
          language: result.language || "en",
          has_word_timestamps: false,
          status: "completed",
          created_at: now,
          updated_at: completedAt,
        });
        if (!trErr) {
          await sb.from("transcript_segments").insert(
            result.transcriptSegments.map((seg, idx) => ({
              id: crypto.randomUUID(),
              transcript_id: transcriptId,
              segment_index: idx,
              speaker_label: seg.speaker_label,
              start_ms: seg.start_ms,
              end_ms: seg.end_ms,
              text: seg.text,
              words_jsonb: [],
              is_user_edited: false,
            }))
          );
        }
      }

      const candidateRows = result.candidates.map((cand) => ({
        id: crypto.randomUUID(),
        analysis_id: analysisId,
        video_id: videoId,
        start_ms: cand.start_ms,
        end_ms: cand.end_ms,
        title: cand.title,
        topic: cand.topic,
        description: cand.reason,
        reason: cand.reason,
        scores_jsonb: { hook: cand.composite_score, pacing: cand.composite_score },
        composite_score: cand.composite_score,
        suggested_aspect_ratio: cand.suggested_aspect_ratio,
        suggested_caption_style: cand.suggested_caption_style,
        confidence: 0.9,
        is_duplicate: false,
        created_at: completedAt,
        updated_at: completedAt,
      }));

      const { error: candErr } = await sb.from("clip_candidates").insert(candidateRows);
      if (candErr) throw new Error(candErr.message);

      const { data: existingClips } = await sb
        .from("clips")
        .select("id")
        .eq("project_id", video.project_id)
        .eq("video_id", videoId)
        .limit(1);

      let autoClipId: string | null = existingClips?.[0]?.id ?? null;
      if (!autoClipId && candidateRows.length > 0) {
        const top = candidateRows[0];
        autoClipId = crypto.randomUUID();
        const { error: clipErr } = await sb.from("clips").insert({
          id: autoClipId,
          project_id: video.project_id,
          video_id: videoId,
          candidate_id: top.id,
          owner_id: user.id,
          title: top.title,
          start_ms: top.start_ms,
          end_ms: top.end_ms,
          aspect_ratio: top.suggested_aspect_ratio,
          editing_style: editingStyle,
          status: "draft",
          created_at: completedAt,
          updated_at: completedAt,
        });
        if (!clipErr) {
          await sb.from("editing_instructions").insert({
            id: crypto.randomUUID(),
            clip_id: autoClipId,
            version: 1,
            crop_mode: "auto",
            crop_keyframes_jsonb: [],
            subtitle_style_jsonb: { preset: top.suggested_caption_style },
            audio_settings_jsonb: { noise_reduction: true, normalize_audio: true, remove_silence: false },
            broll_assets_jsonb: [],
            effects_jsonb: {},
            created_at: completedAt,
            updated_at: completedAt,
          });
        }
      }

      const nextAvailable = Math.max(0, available - 1);
      await sb.from("credit_balances").upsert(
        {
          owner_id: user.id,
          available_credits: nextAvailable,
          reserved_credits: bal?.reserved_credits ?? 0,
          updated_at: completedAt,
        },
        { onConflict: "owner_id" }
      );
      await sb.from("credit_transactions").upsert(
        {
          id: crypto.randomUUID(),
          owner_id: user.id,
          delta: -1,
          balance_after: nextAvailable,
          tx_type: "deduct",
          idempotency_key: `analysis:${analysisId}`,
          reason: `Gemini AI YouTube clip analysis (${result.model})`,
          created_at: completedAt,
        },
        { onConflict: "idempotency_key" }
      );

      await sb.from("videos").update({ status: "analyzed", updated_at: completedAt }).eq("id", videoId);

      return NextResponse.json(
        {
          analysis_id: analysisId,
          status: "completed",
          credits_reserved: 1,
          model: result.model,
          candidates_count: candidateRows.length,
          segments_count: result.transcriptSegments.length,
          auto_clip_id: autoClipId,
        },
        { status: 200 }
      );
    }

    await sb.from("ai_analyses").insert({
      id: analysisId,
      video_id: videoId,
      provider: "gemini",
      model: defaultModel,
      prompt_version: "v1",
      target_duration_preset: durationPreset,
      editing_style: editingStyle,
      status: "queued",
      token_usage_jsonb: {},
      estimated_cost_usd: 0,
      validated_output_jsonb: {},
      created_at: now,
      updated_at: now,
    });

    const newBal = available - 1;
    await sb.from("credit_balances").upsert(
      {
        owner_id: user.id,
        available_credits: newBal,
        reserved_credits: (bal?.reserved_credits ?? 0) + 1,
        updated_at: now,
      },
      { onConflict: "owner_id" }
    );

    return NextResponse.json(
      {
        analysis_id: analysisId,
        status: "queued",
        credits_reserved: 1,
        model: defaultModel,
      },
      { status: 202 }
    );
  } catch (err) {
    return errorResponse(err);
  }
}
