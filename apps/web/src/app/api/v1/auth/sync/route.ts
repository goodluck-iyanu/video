import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse } from "@/lib/server-supabase";

export async function POST(req: Request) {
  try {
    const user = await authenticateRequest(req);
    return NextResponse.json({ user_id: user.id, email: user.email, role: user.role, status: "active" });
  } catch (err) {
    return errorResponse(err);
  }
}
