import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  CREDIT_PACKS,
  authenticateRequest,
  ensurePlansSeeded,
  errorResponse,
  getSupabaseAdmin,
} from "@/lib/server-supabase";

export async function POST(req: Request) {
  try {
    const user = await authenticateRequest(req);
    const body = (await req.json()) as {
      purpose?: string;
      plan_code?: string;
      billing_cycle?: string;
      pack_code?: string;
      callback_url?: string;
    };

    const paystackKey = process.env.PAYSTACK_SECRET_KEY || "";
    if (!paystackKey) {
      return NextResponse.json({ detail: "PAYSTACK_SECRET_KEY is not configured on the server" }, { status: 500 });
    }

    const sb = getSupabaseAdmin();
    await ensurePlansSeeded(sb);

    const purpose = body.purpose === "credit_topup" ? "credit_topup" : "subscription";
    const billingCycle = body.billing_cycle === "annual" ? "annual" : "monthly";
    let amountMinor = 0;
    let currency = "NGN";
    let planId: string | null = null;
    let creditsPurchased: number | null = null;

    if (purpose === "subscription") {
      if (!body.plan_code || body.plan_code === "free") {
        return NextResponse.json({ detail: "Valid paid plan_code required" }, { status: 400 });
      }
      const { data: plan } = await sb
        .from("pricing_plans")
        .select("*")
        .eq("code", body.plan_code)
        .eq("is_active", true)
        .maybeSingle();
      if (!plan) return NextResponse.json({ detail: "Plan not found" }, { status: 404 });

      planId = plan.id;
      currency = plan.currency;
      amountMinor = billingCycle === "annual" ? plan.price_annual_minor : plan.price_monthly_minor;
      creditsPurchased = plan.monthly_credits;
    } else {
      const pack = CREDIT_PACKS.find((p) => p.code === body.pack_code);
      if (!pack) return NextResponse.json({ detail: "Credit pack not found" }, { status: 404 });
      amountMinor = pack.amount_minor;
      currency = pack.currency;
      creditsPurchased = pack.credits;
    }

    const reference = `cf_${crypto.randomBytes(10).toString("hex")}`;
    const now = new Date().toISOString();
    await sb.from("payments").insert({
      id: crypto.randomUUID(),
      user_id: user.id,
      provider: "paystack",
      reference,
      amount_minor: amountMinor,
      currency,
      purpose,
      status: "pending",
      plan_id: planId,
      credits_purchased: creditsPurchased,
      metadata_jsonb: { billing_cycle: billingCycle, plan_code: body.plan_code, pack_code: body.pack_code },
      created_at: now,
      updated_at: now,
    });

    const origin = new URL(req.url).origin;
    const callbackUrl = body.callback_url || `${origin}/dashboard/billing?reference=${reference}`;

    const psResp = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${paystackKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: user.email,
        amount: amountMinor,
        currency,
        reference,
        callback_url: callbackUrl,
        metadata: { user_id: user.id, purpose },
      }),
    });

    const psJson = (await psResp.json()) as { status?: boolean; message?: string; data?: { authorization_url: string; reference: string } };
    if (!psResp.ok || !psJson.status || !psJson.data) {
      await sb.from("payments").update({ status: "failed" }).eq("reference", reference);
      return NextResponse.json({ detail: psJson.message || "Paystack initialization failed" }, { status: 502 });
    }

    return NextResponse.json({
      reference: psJson.data.reference,
      authorization_url: psJson.data.authorization_url,
      amount_minor: amountMinor,
      currency,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
