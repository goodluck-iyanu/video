import crypto from "crypto";
import { NextResponse } from "next/server";
import { errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { subject?: string; description?: string };
    const now = new Date().toISOString();
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("support_tickets")
      .insert({
        id: crypto.randomUUID(),
        user_id: null,
        category: "copyright",
        subject: (body.subject || "").trim().slice(0, 240),
        description: (body.description || "").trim().slice(0, 4000),
        status: "open",
        priority: "high",
        created_at: now,
        updated_at: now,
      })
      .select("id")
      .single();

    if (error) throw new Error(error.message);
    return NextResponse.json({ id: data.id, status: "received" }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
