import { NextResponse } from "next/server";
import { DEFAULT_PLANS_SEED, ensurePlansSeeded, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET() {
  try {
    const sb = getSupabaseAdmin();
    await ensurePlansSeeded(sb);
    const { data, error } = await sb
      .from("pricing_plans")
      .select("code,name,currency,price_monthly_minor,price_annual_minor,monthly_credits,max_upload_mb,max_duration_sec,watermark_required,features_jsonb")
      .eq("is_active", true)
      .order("price_monthly_minor", { ascending: true });

    if (error) throw error;

    const formatted = (data ?? []).map((p) => ({
      code: p.code,
      name: p.name,
      currency: p.currency,
      price_monthly_minor: p.price_monthly_minor,
      price_annual_minor: p.price_annual_minor,
      monthly_credits: p.monthly_credits,
      max_upload_mb: p.max_upload_mb,
      max_duration_sec: p.max_duration_sec,
      watermark_required: p.watermark_required,
      features: p.features_jsonb ?? {},
    }));
    return NextResponse.json(formatted);
  } catch {
    // Fallback to configured plan catalog if DB tables haven't been created yet
    return NextResponse.json(
      DEFAULT_PLANS_SEED.map((p) => ({
        code: p.code,
        name: p.name,
        currency: p.currency,
        price_monthly_minor: p.price_monthly_minor,
        price_annual_minor: p.price_annual_minor,
        monthly_credits: p.monthly_credits,
        max_upload_mb: p.max_upload_mb,
        max_duration_sec: p.max_duration_sec,
        watermark_required: p.watermark_required,
        features: p.features_jsonb,
      }))
    );
  }
}
