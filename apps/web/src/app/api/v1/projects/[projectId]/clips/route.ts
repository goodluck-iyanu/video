import crypto from "crypto";
import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { projectId } = await params;
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("clips")
      .select("id,project_id,video_id,title,start_ms,end_ms,aspect_ratio,editing_style,status")
      .eq("project_id", projectId)
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);
    return NextResponse.json(data ?? []);
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { projectId } = await params;
    const body = (await req.json()) as {
      video_id: string;
      candidate_id?: string | null;
      title: string;
      start_ms: number;
      end_ms: number;
      aspect_ratio?: string;
      editing_style?: string;
    };
    if (!body.video_id || body.end_ms <= body.start_ms) {
      return NextResponse.json({ detail: "Valid video_id and start_ms < end_ms required" }, { status: 400 });
    }
    const now = new Date().toISOString();
    const clipId = crypto.randomUUID();
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("clips")
      .insert({
        id: clipId,
        project_id: projectId,
        video_id: body.video_id,
        candidate_id: body.candidate_id ?? null,
        owner_id: user.id,
        title: (body.title || "Untitled Clip").trim(),
        start_ms: body.start_ms,
        end_ms: body.end_ms,
        aspect_ratio: body.aspect_ratio || "9:16",
        editing_style: body.editing_style || "clean_professional",
        status: "draft",
        created_at: now,
        updated_at: now,
      })
      .select("id,title,status")
      .single();

    if (error) throw new Error(error.message);
    await sb.from("editing_instructions").insert({
      id: crypto.randomUUID(),
      clip_id: clipId,
      version: 1,
      crop_mode: "auto",
      crop_keyframes_jsonb: [],
      subtitle_style_jsonb: { preset: "bold_creator" },
      audio_settings_jsonb: { noise_reduction: true, normalize_audio: true, remove_silence: false },
      broll_assets_jsonb: [],
      effects_jsonb: {},
      created_at: now,
      updated_at: now,
    });
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
