import { createClient, SupabaseClient } from "@supabase/supabase-js";
import crypto from "crypto";

export interface AuthUser {
  id: string;
  email: string;
  role: string;
}

export const DEFAULT_PLANS_SEED = [
  {
    code: "free",
    name: "Free",
    currency: "NGN",
    price_monthly_minor: 0,
    price_annual_minor: 0,
    monthly_credits: 5,
    max_upload_mb: 500,
    max_duration_sec: 600,
    watermark_required: true,
    features_jsonb: { max_resolution: "720p", brand_kits: 0, priority_queue: false, api_access: false },
    is_active: true,
  },
  {
    code: "starter",
    name: "Starter",
    currency: "NGN",
    price_monthly_minor: 500000,
    price_annual_minor: 4800000,
    monthly_credits: 20,
    max_upload_mb: 1024,
    max_duration_sec: 1800,
    watermark_required: false,
    features_jsonb: { max_resolution: "1080p", brand_kits: 1, priority_queue: false, api_access: false },
    is_active: true,
  },
  {
    code: "creator",
    name: "Creator",
    currency: "NGN",
    price_monthly_minor: 1200000,
    price_annual_minor: 11520000,
    monthly_credits: 60,
    max_upload_mb: 2048,
    max_duration_sec: 3600,
    watermark_required: false,
    features_jsonb: { max_resolution: "1080p", brand_kits: 3, priority_queue: true, api_access: false },
    is_active: true,
  },
  {
    code: "pro",
    name: "Professional",
    currency: "NGN",
    price_monthly_minor: 2500000,
    price_annual_minor: 24000000,
    monthly_credits: 150,
    max_upload_mb: 4096,
    max_duration_sec: 7200,
    watermark_required: false,
    features_jsonb: { max_resolution: "4k", brand_kits: 10, priority_queue: true, api_access: true, white_label: true },
    is_active: true,
  },
];

export const CREDIT_PACKS = [
  { code: "pack_25", name: "25 Credits Top-Up", credits: 25, amount_minor: 600000, currency: "NGN" },
  { code: "pack_75", name: "75 Credits Top-Up", credits: 75, amount_minor: 1500000, currency: "NGN" },
  { code: "pack_200", name: "200 Credits Top-Up", credits: 200, amount_minor: 3500000, currency: "NGN" },
];

export function getSupabaseAdmin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !serviceKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_SUPABASE_URL must be configured on the server.");
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function authenticateRequest(req: Request): Promise<AuthUser> {
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    throw new Error("UNAUTHORIZED: Missing bearer token");
  }
  const sb = getSupabaseAdmin();
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) {
    throw new Error("UNAUTHORIZED: Invalid or expired token");
  }
  const email = data.user.email || `${data.user.id}@user.local`;
  const provisioned = await ensureUserProvisioned(sb, data.user.id, email, String(data.user.user_metadata?.display_name || ""));
  if (provisioned.status === "suspended") {
    throw new Error("FORBIDDEN: Account suspended");
  }
  return provisioned;
}

export async function ensurePlansSeeded(sb: SupabaseClient) {
  const { data: existing } = await sb.from("pricing_plans").select("code");
  if (!existing || existing.length === 0) {
    const now = new Date().toISOString();
    await sb.from("pricing_plans").upsert(
      DEFAULT_PLANS_SEED.map((p) => ({ id: crypto.randomUUID(), ...p, created_at: now, updated_at: now })),
      { onConflict: "code" }
    );
  }
}

export async function ensureUserProvisioned(
  sb: SupabaseClient,
  userId: string,
  email: string,
  displayName = ""
): Promise<AuthUser & { status: string }> {
  const { data: existing } = await sb.from("users").select("id,email,role,status").eq("id", userId).maybeSingle();
  if (existing) {
    return existing;
  }

  const now = new Date().toISOString();
  await ensurePlansSeeded(sb);

  await sb.from("users").upsert(
    { id: userId, email, role: "user", status: "active", mfa_enforced: false, created_at: now, updated_at: now },
    { onConflict: "id" }
  );

  await sb.from("profiles").upsert(
    {
      user_id: userId,
      display_name: displayName || email.split("@")[0],
      timezone: "UTC",
      locale: "en",
      preferred_currency: "NGN",
      marketing_opt_in: false,
      updated_at: now,
    },
    { onConflict: "user_id" }
  );

  const { data: freePlan } = await sb.from("pricing_plans").select("id,monthly_credits").eq("code", "free").maybeSingle();
  const initialCredits = freePlan?.monthly_credits ?? 5;

  if (freePlan?.id) {
    const end = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
    await sb.from("subscriptions").insert({
      id: crypto.randomUUID(),
      user_id: userId,
      plan_id: freePlan.id,
      provider: "system",
      billing_cycle: "monthly",
      status: "active",
      current_period_start: now,
      current_period_end: end,
      cancel_at_period_end: false,
      created_at: now,
      updated_at: now,
    });
  }

  await sb.from("credit_balances").upsert(
    { owner_id: userId, available_credits: initialCredits, reserved_credits: 0, updated_at: now },
    { onConflict: "owner_id" }
  );

  await sb.from("credit_transactions").upsert(
    {
      id: crypto.randomUUID(),
      owner_id: userId,
      delta: initialCredits,
      balance_after: initialCredits,
      tx_type: "grant",
      idempotency_key: `signup-grant:${userId}`,
      reason: "Initial Free tier monthly credits",
      created_at: now,
    },
    { onConflict: "idempotency_key" }
  );

  return { id: userId, email, role: "user", status: "active" };
}

export function verifyPaystackSignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = crypto.createHmac("sha512", secret).update(rawBody).digest("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature.trim().toLowerCase()));
  } catch {
    return false;
  }
}

export function errorResponse(err: unknown) {
  const msg = err instanceof Error ? err.message : "Internal server error";
  if (msg.startsWith("UNAUTHORIZED:")) {
    return Response.json({ detail: msg }, { status: 401 });
  }
  if (msg.startsWith("FORBIDDEN:")) {
    return Response.json({ detail: msg }, { status: 403 });
  }
  return Response.json({ detail: msg }, { status: 500 });
}
