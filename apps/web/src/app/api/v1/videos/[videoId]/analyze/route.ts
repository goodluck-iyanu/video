import crypto from "crypto";
import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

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
      .select("id,original_filename")
      .eq("id", videoId)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (!video) return NextResponse.json({ detail: "Video not found" }, { status: 404 });

    const { data: bal } = await sb
      .from("credit_balances")
      .select("available_credits")
      .eq("owner_id", user.id)
      .maybeSingle();

    if ((bal?.available_credits ?? 0) < 1) {
      return NextResponse.json({ detail: "Insufficient credits" }, { status: 402 });
    }

    const now = new Date().toISOString();
    const analysisId = crypto.randomUUID();
    const model = process.env.GEMINI_ANALYSIS_MODEL || "gemini-3.8-flash";

    await sb.from("ai_analyses").insert({
      id: analysisId,
      video_id: videoId,
      provider: "gemini",
      model,
      prompt_version: "v1",
      target_duration_preset: body.target_duration_preset || "60s",
      editing_style: body.editing_style || "clean_professional",
      status: "queued",
      token_usage_jsonb: {},
      estimated_cost_usd: 0,
      validated_output_jsonb: {},
      created_at: now,
      updated_at: now,
    });

    const newBal = (bal?.available_credits ?? 1) - 1;
    await sb.from("credit_balances").upsert({
      owner_id: user.id,
      available_credits: newBal,
      reserved_credits: 1,
      updated_at: now,
    });

    return NextResponse.json(
      {
        analysis_id: analysisId,
        status: "queued",
        credits_reserved: 1,
        model,
      },
      { status: 202 }
    );
  } catch (err) {
    return errorResponse(err);
  }
}
