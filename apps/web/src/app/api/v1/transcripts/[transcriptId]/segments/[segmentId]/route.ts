import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ transcriptId: string; segmentId: string }> }
) {
  try {
    const user = await authenticateRequest(req);
    const { transcriptId, segmentId } = await params;
    const body = (await req.json()) as { text?: string };
    const nextText = (body.text ?? "").trim();
    if (!nextText) {
      return NextResponse.json({ detail: "Segment text cannot be empty" }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    const { data: transcript } = await sb
      .from("transcripts")
      .select("id,video_id")
      .eq("id", transcriptId)
      .maybeSingle();

    if (!transcript) {
      return NextResponse.json({ detail: "Transcript not found" }, { status: 404 });
    }

    const { data: video } = await sb
      .from("videos")
      .select("id")
      .eq("id", transcript.video_id)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (!video) {
      return NextResponse.json({ detail: "Forbidden" }, { status: 403 });
    }

    const { error } = await sb
      .from("transcript_segments")
      .update({ text: nextText, is_user_edited: true })
      .eq("id", segmentId)
      .eq("transcript_id", transcriptId);

    if (error) throw new Error(error.message);
    return NextResponse.json({ id: segmentId, text: nextText, is_user_edited: true });
  } catch (err) {
    return errorResponse(err);
  }
}
