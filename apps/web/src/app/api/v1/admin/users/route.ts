import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET(req: Request) {
  try {
    const user = await authenticateRequest(req);
    if (!["admin", "super_admin"].includes(user.role)) {
      return NextResponse.json({ detail: "Admin access required" }, { status: 403 });
    }
    const sb = getSupabaseAdmin();
    const { data: users } = await sb
      .from("users")
      .select("id,email,role,status,created_at,credit_balances(available_credits)")
      .order("created_at", { ascending: false })
      .limit(100);

    return NextResponse.json(
      (users ?? []).map((u) => {
        const bal = (u.credit_balances as unknown as { available_credits?: number } | null) ?? null;
        return {
          id: u.id,
          email: u.email,
          role: u.role,
          status: u.status,
          available_credits: bal?.available_credits ?? 0,
          created_at: u.created_at,
        };
      })
    );
  } catch (err) {
    return errorResponse(err);
  }
}
