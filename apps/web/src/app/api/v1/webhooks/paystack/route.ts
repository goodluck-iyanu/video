import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin, verifyPaystackSignature } from "@/lib/server-supabase";

export async function POST(req: Request) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-paystack-signature");
  const secret = process.env.PAYSTACK_WEBHOOK_SECRET || process.env.PAYSTACK_SECRET_KEY || "";

  if (!verifyPaystackSignature(rawBody, signature, secret)) {
    return NextResponse.json({ detail: "Invalid Paystack signature" }, { status: 401 });
  }

  const payload = JSON.parse(rawBody) as { event?: string; data?: Record<string, unknown> };
  const eventType = String(payload.event ?? "unknown");
  const data = payload.data ?? {};
  const eventId = `${eventType}:${String(data.id ?? data.reference ?? crypto.randomUUID())}`;

  const sb = getSupabaseAdmin();
  const { data: existing } = await sb
    .from("payment_webhooks")
    .select("id")
    .eq("event_id", eventId)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ status: "duplicate_ignored" });
  }

  const now = new Date().toISOString();
  await sb.from("payment_webhooks").insert({
    id: crypto.randomUUID(),
    provider: "paystack",
    event_id: eventId,
    event_type: eventType,
    signature_valid: true,
    payload_jsonb: payload,
    processing_status: "processed",
    received_at: now,
    processed_at: now,
  });

  const reference = typeof data.reference === "string" ? data.reference : null;
  if (eventType === "charge.success" && reference) {
    const { data: payment } = await sb.from("payments").select("*").eq("reference", reference).maybeSingle();
    if (payment && payment.status !== "success" && Number(data.amount ?? 0) >= payment.amount_minor) {
      await sb.from("payments").update({ status: "success", verified_at: now, updated_at: now }).eq("id", payment.id);
      if (payment.credits_purchased) {
        const idempKey = `payment:${payment.reference}`;
        const { data: dupTx } = await sb
          .from("credit_transactions")
          .select("id")
          .eq("idempotency_key", idempKey)
          .maybeSingle();
        if (!dupTx) {
          const { data: bal } = await sb
            .from("credit_balances")
            .select("available_credits")
            .eq("owner_id", payment.user_id)
            .maybeSingle();
          const newBal = (bal?.available_credits ?? 0) + Number(payment.credits_purchased);
          await sb
            .from("credit_balances")
            .upsert({ owner_id: payment.user_id, available_credits: newBal, reserved_credits: 0, updated_at: now });
          await sb.from("credit_transactions").insert({
            id: crypto.randomUUID(),
            owner_id: payment.user_id,
            delta: Number(payment.credits_purchased),
            balance_after: newBal,
            tx_type: payment.purpose === "subscription" ? "grant" : "topup",
            idempotency_key: idempKey,
            reference_type: "payment",
            reference_id: payment.id,
            reason: `Paystack verified payment (${payment.reference})`,
            created_at: now,
          });
        }
      }
    }
  }

  return NextResponse.json({ status: "processed", event_id: eventId });
}
