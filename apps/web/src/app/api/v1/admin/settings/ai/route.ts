import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

const DEFAULT_AI_CFG = {
  primary_provider: "gemini",
  gemini_billing_tier: process.env.GEMINI_BILLING_TIER || "free",
  gemini_analysis_model: process.env.GEMINI_ANALYSIS_MODEL || "gemini-3.8-flash",
  gemini_lite_model: process.env.GEMINI_LITE_MODEL || "gemini-3.5-flash-lite",
  gemini_transcribe_model: process.env.GEMINI_TRANSCRIBE_MODEL || "gemini-3.5-transcribe",
  gemini_escalation_model: process.env.GEMINI_ESCALATION_MODEL || "gemini-3.8-flash",
};

export async function GET(req: Request) {
  try {
    const admin = await authenticateRequest(req);
    if (!["admin", "super_admin"].includes(admin.role)) {
      return NextResponse.json({ detail: "Admin access required" }, { status: 403 });
    }
    const sb = getSupabaseAdmin();
    const { data } = await sb.from("platform_settings").select("value_jsonb").eq("key", "ai_models").maybeSingle();
    return NextResponse.json({ ...DEFAULT_AI_CFG, ...((data?.value_jsonb as Record<string, unknown>) || {}) });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const admin = await authenticateRequest(req);
    if (!["admin", "super_admin"].includes(admin.role)) {
      return NextResponse.json({ detail: "Admin access required" }, { status: 403 });
    }
    const body = (await req.json()) as Record<string, unknown>;
    const sb = getSupabaseAdmin();
    const { data } = await sb.from("platform_settings").select("value_jsonb").eq("key", "ai_models").maybeSingle();
    const nextCfg = { ...DEFAULT_AI_CFG, ...((data?.value_jsonb as Record<string, unknown>) || {}), ...body };

    await sb.from("platform_settings").upsert({
      key: "ai_models",
      value_jsonb: nextCfg,
      updated_by: admin.id,
      updated_at: new Date().toISOString(),
    });
    return NextResponse.json(nextCfg);
  } catch (err) {
    return errorResponse(err);
  }
}
