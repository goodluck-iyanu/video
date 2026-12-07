import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET(req: Request) {
  try {
    const user = await authenticateRequest(req);
    const sb = getSupabaseAdmin();

    const [{ data: bal }, { data: txs }] = await Promise.all([
      sb.from("credit_balances").select("available_credits,reserved_credits").eq("owner_id", user.id).maybeSingle(),
      sb
        .from("credit_transactions")
        .select("id,delta,balance_after,tx_type,reason,created_at")
        .eq("owner_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    return NextResponse.json({
      available_credits: bal?.available_credits ?? 0,
      reserved_credits: bal?.reserved_credits ?? 0,
      transactions: txs ?? [],
    });
  } catch (err) {
    return errorResponse(err);
  }
}
