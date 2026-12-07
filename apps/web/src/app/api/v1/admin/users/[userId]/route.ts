import crypto from "crypto";
import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function PATCH(req: Request, { params }: { params: Promise<{ userId: string }> }) {
  try {
    const admin = await authenticateRequest(req);
    if (!["admin", "super_admin"].includes(admin.role)) {
      return NextResponse.json({ detail: "Admin access required" }, { status: 403 });
    }
    const { userId } = await params;
    const body = (await req.json()) as {
      status?: string;
      role?: string;
      credit_adjustment?: number;
      adjustment_reason?: string;
    };
    const sb = getSupabaseAdmin();
    const now = new Date().toISOString();

    const updates: Record<string, unknown> = { updated_at: now };
    if (body.status && ["active", "suspended"].includes(body.status)) updates.status = body.status;
    if (body.role && ["user", "moderator", "admin", "super_admin"].includes(body.role)) updates.role = body.role;
    await sb.from("users").update(updates).eq("id", userId);

    if (body.credit_adjustment && body.credit_adjustment > 0 && body.adjustment_reason) {
      const { data: bal } = await sb
        .from("credit_balances")
        .select("available_credits")
        .eq("owner_id", userId)
        .maybeSingle();
      const newBal = (bal?.available_credits ?? 0) + body.credit_adjustment;
      await sb.from("credit_balances").upsert({ owner_id: userId, available_credits: newBal, reserved_credits: 0, updated_at: now });
      await sb.from("credit_transactions").insert({
        id: crypto.randomUUID(),
        owner_id: userId,
        delta: body.credit_adjustment,
        balance_after: newBal,
        tx_type: "admin_adjust",
        idempotency_key: `admin-adj:${crypto.randomUUID()}`,
        reason: body.adjustment_reason,
        actor_id: admin.id,
        created_at: now,
      });
    }

    await sb.from("audit_logs").insert({
      id: crypto.randomUUID(),
      actor_id: admin.id,
      actor_role: admin.role,
      action: "admin.user.update",
      target_type: "user",
      target_id: userId,
      metadata_jsonb: body,
      created_at: now,
    });

    return NextResponse.json({ id: userId, status: "updated" });
  } catch (err) {
    return errorResponse(err);
  }
}
