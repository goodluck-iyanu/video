import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET(req: Request, { params }: { params: Promise<{ videoId: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { videoId } = await params;
    const sb = getSupabaseAdmin();

    const { data: video } = await sb
      .from("videos")
      .select("id,source_type,source_url,original_filename,original_storage_key")
      .eq("id", videoId)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (!video) {
      return NextResponse.json({ detail: "Video not found" }, { status: 404 });
    }

    let mediaUrl: string | null = null;
    if (video.original_storage_key) {
      const { data: signed } = await sb.storage
        .from("videos")
        .createSignedUrl(video.original_storage_key, 3600);
      mediaUrl = signed?.signedUrl ?? null;
    } else if (
      video.source_type === "url" &&
      video.source_url &&
      /\.(mp4|mov|webm|m4v)(\?|$)/i.test(video.source_url)
    ) {
      mediaUrl = video.source_url;
    }

    return NextResponse.json({
      video_id: video.id,
      source_type: video.source_type,
      source_url: video.source_url,
      original_filename: video.original_filename,
      media_url: mediaUrl,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
