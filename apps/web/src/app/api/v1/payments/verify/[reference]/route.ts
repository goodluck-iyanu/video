import crypto from "crypto";
import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET(req: Request, { params }: { params: Promise<{ reference: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { reference } = await params;
    const paystackKey = process.env.PAYSTACK_SECRET_KEY || "";
    if (!paystackKey) {
      return NextResponse.json({ detail: "PAYSTACK_SECRET_KEY not configured" }, { status: 500 });
    }

    const sb = getSupabaseAdmin();
    const { data: payment } = await sb
      .from("payments")
      .select("*")
      .eq("reference", reference)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!payment) return NextResponse.json({ detail: "Payment not found" }, { status: 404 });
    if (payment.status === "success") {
      return NextResponse.json({ reference: payment.reference, status: "success", verified: true });
    }

    const psResp = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${paystackKey}` },
    });
    const psJson = (await psResp.json()) as {
      data?: { status: string; amount: number; currency: string };
    };
    const vData = psJson.data;
    if (!psResp.ok || !vData || vData.status !== "success" || vData.amount < payment.amount_minor) {
      await sb.from("payments").update({ status: "failed" }).eq("id", payment.id);
      return NextResponse.json({ detail: "Payment verification failed" }, { status: 400 });
    }

    const now = new Date().toISOString();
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
          .eq("owner_id", user.id)
          .maybeSingle();
        const newBal = (bal?.available_credits ?? 0) + Number(payment.credits_purchased);
        await sb
          .from("credit_balances")
          .upsert({ owner_id: user.id, available_credits: newBal, reserved_credits: 0, updated_at: now });
        await sb.from("credit_transactions").insert({
          id: crypto.randomUUID(),
          owner_id: user.id,
          delta: Number(payment.credits_purchased),
          balance_after: newBal,
          tx_type: payment.purpose === "subscription" ? "grant" : "topup",
          idempotency_key: idempKey,
          reference_type: "payment",
          reference_id: payment.id,
          reason: `Verified Paystack payment (${payment.reference})`,
          created_at: now,
        });
      }
    }

    return NextResponse.json({ reference: payment.reference, status: "success", verified: true });
  } catch (err) {
    return errorResponse(err);
  }
}
