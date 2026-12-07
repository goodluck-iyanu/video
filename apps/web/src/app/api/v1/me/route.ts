import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET(req: Request) {
  try {
    const user = await authenticateRequest(req);
    const sb = getSupabaseAdmin();

    const [{ data: profile }, { data: balance }, { data: sub }, { count: unreadCount }, { data: storageRows }] =
      await Promise.all([
        sb.from("profiles").select("*").eq("user_id", user.id).maybeSingle(),
        sb.from("credit_balances").select("*").eq("owner_id", user.id).maybeSingle(),
        sb
          .from("subscriptions")
          .select("status, pricing_plans(code,name,watermark_required,max_upload_mb,max_duration_sec)")
          .eq("user_id", user.id)
          .eq("status", "active")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        sb.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("read_at", null),
        sb.from("storage_records").select("size_bytes").eq("owner_id", user.id).is("deleted_at", null),
      ]);

    const storageUsed = (storageRows ?? []).reduce((sum, r) => sum + Number(r.size_bytes || 0), 0);
    const planRaw = (sub?.pricing_plans as unknown as Record<string, unknown> | null) ?? null;

    return NextResponse.json({
      user: { id: user.id, email: user.email, role: user.role, status: "active" },
      profile: {
        display_name: profile?.display_name ?? user.email.split("@")[0],
        timezone: profile?.timezone ?? "UTC",
        locale: profile?.locale ?? "en",
        preferred_currency: profile?.preferred_currency ?? "NGN",
        marketing_opt_in: Boolean(profile?.marketing_opt_in),
      },
      credits: {
        available: balance?.available_credits ?? 0,
        reserved: balance?.reserved_credits ?? 0,
      },
      plan: {
        code: String(planRaw?.code ?? "free"),
        name: String(planRaw?.name ?? "Free"),
        watermark_required: Boolean(planRaw?.watermark_required ?? true),
        max_upload_mb: Number(planRaw?.max_upload_mb ?? 500),
        max_duration_sec: Number(planRaw?.max_duration_sec ?? 600),
      },
      unread_notifications: unreadCount ?? 0,
      storage_used_bytes: storageUsed,
    });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await authenticateRequest(req);
    const body = (await req.json()) as Record<string, unknown>;
    const sb = getSupabaseAdmin();

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.display_name === "string") updates.display_name = body.display_name.trim().slice(0, 120);
    if (typeof body.timezone === "string") updates.timezone = body.timezone.trim().slice(0, 64);
    if (typeof body.locale === "string") updates.locale = body.locale.trim().slice(0, 16);
    if (typeof body.preferred_currency === "string" && body.preferred_currency.trim().length === 3) {
      updates.preferred_currency = body.preferred_currency.trim().toUpperCase();
    }
    if (typeof body.marketing_opt_in === "boolean") updates.marketing_opt_in = body.marketing_opt_in;

    await sb.from("profiles").update(updates).eq("user_id", user.id);
    return NextResponse.json({ status: "updated" });
  } catch (err) {
    return errorResponse(err);
  }
}
