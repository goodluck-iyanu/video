import crypto from "crypto";
import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET(req: Request) {
  try {
    const user = await authenticateRequest(req);
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("brand_kits")
      .select("id,name,font_family,colors_jsonb,subtitle_preset_jsonb,default_export_jsonb")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);
    return NextResponse.json(
      (data ?? []).map((b) => ({
        id: b.id,
        name: b.name,
        font_family: b.font_family,
        colors: b.colors_jsonb,
        subtitle_preset: b.subtitle_preset_jsonb,
        default_export: b.default_export_jsonb,
      }))
    );
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await authenticateRequest(req);
    const body = (await req.json()) as {
      name?: string;
      font_family?: string;
      colors?: Record<string, string>;
    };
    const name = (body.name ?? "").trim();
    if (!name) return NextResponse.json({ detail: "Name is required" }, { status: 400 });

    const now = new Date().toISOString();
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("brand_kits")
      .insert({
        id: crypto.randomUUID(),
        owner_id: user.id,
        name: name.slice(0, 120),
        font_family: (body.font_family ?? "DejaVu Sans").trim(),
        colors_jsonb: body.colors ?? { primary: "#FFFFFF", accent: "#3B82F6" },
        subtitle_preset_jsonb: {},
        watermark_jsonb: {},
        default_export_jsonb: { resolution: "1080p", aspect_ratio: "9:16" },
        created_at: now,
        updated_at: now,
      })
      .select("id,name")
      .single();

    if (error) throw new Error(error.message);
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
