import crypto from "crypto";
import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET(req: Request) {
  try {
    const user = await authenticateRequest(req);
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("support_tickets")
      .select("id,category,subject,status,priority,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);
    return NextResponse.json(data ?? []);
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await authenticateRequest(req);
    const body = (await req.json()) as { category?: string; subject?: string; description?: string };
    const now = new Date().toISOString();
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("support_tickets")
      .insert({
        id: crypto.randomUUID(),
        user_id: user.id,
        category: body.category || "other",
        subject: (body.subject || "").trim().slice(0, 240),
        description: (body.description || "").trim().slice(0, 4000),
        status: "open",
        priority: body.category === "copyright" ? "high" : "normal",
        created_at: now,
        updated_at: now,
      })
      .select("id,status")
      .single();

    if (error) throw new Error(error.message);
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
