import crypto from "crypto";
import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

function formatSrtTime(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const hours = Math.floor(safe / 3_600_000);
  const mins = Math.floor((safe % 3_600_000) / 60_000);
  const secs = Math.floor((safe % 60_000) / 1000);
  const millis = safe % 1000;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(millis).padStart(3, "0")}`;
}

export async function POST(req: Request, { params }: { params: Promise<{ clipId: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { clipId } = await params;
    const body = (await req.json()) as {
      resolution?: string;
      codec?: string;
      export_preset?: string;
    };

    const sb = getSupabaseAdmin();
    const { data: clip } = await sb
      .from("clips")
      .select("id,video_id,title,start_ms,end_ms,aspect_ratio")
      .eq("id", clipId)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (!clip) return NextResponse.json({ detail: "Clip not found" }, { status: 404 });

    const { data: video } = await sb
      .from("videos")
      .select("id,source_type,source_url")
      .eq("id", clip.video_id)
      .maybeSingle();

    const { data: transcript } = await sb
      .from("transcripts")
      .select("id")
      .eq("video_id", clip.video_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let srtContent = "";
    if (transcript) {
      const { data: segs } = await sb
        .from("transcript_segments")
        .select("start_ms,end_ms,text")
        .eq("transcript_id", transcript.id)
        .gte("end_ms", clip.start_ms)
        .lte("start_ms", clip.end_ms)
        .order("segment_index", { ascending: true });

      srtContent = (segs ?? [])
        .map((s, idx) => {
          const relStart = Math.max(0, s.start_ms - clip.start_ms);
          const relEnd = Math.max(relStart + 500, Math.min(clip.end_ms - clip.start_ms, s.end_ms - clip.start_ms));
          return `${idx + 1}\n${formatSrtTime(relStart)} --> ${formatSrtTime(relEnd)}\n${s.text}\n`;
        })
        .join("\n");
    }

    const now = new Date().toISOString();
    const jobId = crypto.randomUUID();
    const isYouTube = video?.source_type === "youtube";

    await sb.from("rendering_jobs").insert({
      id: jobId,
      clip_id: clipId,
      owner_id: user.id,
      job_type: isYouTube ? "subtitle_cut_plan" : "mp4_render",
      status: isYouTube ? "completed" : "queued",
      progress_pct: isYouTube ? 100 : 0,
      export_preset: body.export_preset || "tiktok",
      cost_metrics_jsonb: {},
      completed_at: isYouTube ? now : null,
      created_at: now,
      updated_at: now,
    });

    const startSec = (clip.start_ms / 1000).toFixed(2);
    const durSec = ((clip.end_ms - clip.start_ms) / 1000).toFixed(2);

    return NextResponse.json({
      job_id: jobId,
      status: isYouTube ? "subtitle_ready_youtube" : "queued",
      source_type: video?.source_type ?? "upload",
      srt_content: srtContent,
      clip_window: {
        start_sec: Number(startSec),
        duration_sec: Number(durSec),
        aspect_ratio: clip.aspect_ratio,
        resolution: body.resolution || "1080p",
      },
      message: isYouTube
        ? "AI clip timestamps and SRT captions are ready. YouTube Terms prohibit server-side MP4 downloads from third-party links; download the .srt captions or upload your own MP4 file to export a burned-in MP4."
        : "Render job queued for the media worker.",
    });
  } catch (err) {
    return errorResponse(err);
  }
}
