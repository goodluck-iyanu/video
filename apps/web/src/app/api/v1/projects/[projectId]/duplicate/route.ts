import crypto from "crypto";
import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { projectId } = await params;
    const sb = getSupabaseAdmin();

    const { data: src } = await sb
      .from("projects")
      .select("title,description,folder_name")
      .eq("id", projectId)
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!src) return NextResponse.json({ detail: "Project not found" }, { status: 404 });

    const now = new Date().toISOString();
    const { data, error } = await sb
      .from("projects")
      .insert({
        id: crypto.randomUUID(),
        owner_id: user.id,
        title: `${String(src.title).slice(0, 220)} (Copy)`,
        description: src.description,
        folder_name: src.folder_name,
        status: "draft",
        created_at: now,
        updated_at: now,
      })
      .select("id,title,description,folder_name,status,created_at,updated_at")
      .single();

    if (error) throw new Error(error.message);
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
