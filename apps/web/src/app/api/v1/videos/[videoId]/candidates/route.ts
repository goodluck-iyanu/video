import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET(req: Request, { params }: { params: Promise<{ videoId: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { videoId } = await params;
    const sb = getSupabaseAdmin();
    const { data: video } = await sb.from("videos").select("id").eq("id", videoId).eq("owner_id", user.id).maybeSingle();
    if (!video) return NextResponse.json({ detail: "Video not found" }, { status: 404 });

    const { data } = await sb
      .from("clip_candidates")
      .select("id,start_ms,end_ms,title,topic,description,reason,scores_jsonb,composite_score,suggested_aspect_ratio,suggested_caption_style,confidence,is_duplicate")
      .eq("video_id", videoId)
      .eq("is_duplicate", false)
      .order("composite_score", { ascending: false });

    return NextResponse.json(data ?? []);
  } catch (err) {
    return errorResponse(err);
  }
}
