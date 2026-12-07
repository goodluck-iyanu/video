import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function PATCH(req: Request, { params }: { params: Promise<{ clipId: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { clipId } = await params;
    const body = (await req.json()) as Record<string, unknown>;
    const sb = getSupabaseAdmin();
    const now = new Date().toISOString();

    const clipUpdates: Record<string, unknown> = { updated_at: now };
    if (typeof body.title === "string") clipUpdates.title = body.title.trim();
    if (typeof body.start_ms === "number") clipUpdates.start_ms = body.start_ms;
    if (typeof body.end_ms === "number") clipUpdates.end_ms = body.end_ms;
    if (typeof body.aspect_ratio === "string") clipUpdates.aspect_ratio = body.aspect_ratio;
    if (typeof body.editing_style === "string") clipUpdates.editing_style = body.editing_style;

    await sb.from("clips").update(clipUpdates).eq("id", clipId).eq("owner_id", user.id);

    const instUpdates: Record<string, unknown> = { updated_at: now };
    if (typeof body.crop_mode === "string") instUpdates.crop_mode = body.crop_mode;
    if (Array.isArray(body.crop_keyframes)) instUpdates.crop_keyframes_jsonb = body.crop_keyframes;
    if (body.subtitle_style) instUpdates.subtitle_style_jsonb = body.subtitle_style;
    if (body.audio_settings) instUpdates.audio_settings_jsonb = body.audio_settings;
    await sb.from("editing_instructions").update(instUpdates).eq("clip_id", clipId);

    return NextResponse.json({ id: clipId, status: "saved" });
  } catch (err) {
    return errorResponse(err);
  }
}
