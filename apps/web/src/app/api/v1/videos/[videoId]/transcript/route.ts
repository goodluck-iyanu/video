import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET(req: Request, { params }: { params: Promise<{ videoId: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { videoId } = await params;
    const sb = getSupabaseAdmin();
    const { data: video } = await sb.from("videos").select("id").eq("id", videoId).eq("owner_id", user.id).maybeSingle();
    if (!video) return NextResponse.json({ detail: "Video not found" }, { status: 404 });

    const { data: transcript } = await sb
      .from("transcripts")
      .select("id,provider,model,language,has_word_timestamps")
      .eq("video_id", videoId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!transcript) return NextResponse.json({ transcript: null, segments: [] });

    const { data: segments } = await sb
      .from("transcript_segments")
      .select("id,segment_index,speaker_label,start_ms,end_ms,text,words_jsonb,is_user_edited")
      .eq("transcript_id", transcript.id)
      .order("segment_index", { ascending: true });

    return NextResponse.json({ transcript, segments: segments ?? [] });
  } catch (err) {
    return errorResponse(err);
  }
}
