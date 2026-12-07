import crypto from "crypto";
import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET(req: Request) {
  try {
    const user = await authenticateRequest(req);
    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q")?.trim();
    const folder = searchParams.get("folder")?.trim();
    const statusFilter = searchParams.get("status")?.trim();

    const sb = getSupabaseAdmin();
    let query = sb
      .from("projects")
      .select("id,title,description,folder_name,status,created_at,updated_at")
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false });

    if (folder) query = query.eq("folder_name", folder);
    if (statusFilter) query = query.eq("status", statusFilter);
    if (q) query = query.ilike("title", `%${q}%`);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return NextResponse.json(data ?? []);
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await authenticateRequest(req);
    const body = (await req.json()) as { title?: string; description?: string; folder_name?: string };
    const title = (body.title ?? "").trim();
    if (!title) {
      return NextResponse.json({ detail: "Project title is required" }, { status: 400 });
    }

    const now = new Date().toISOString();
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("projects")
      .insert({
        id: crypto.randomUUID(),
        owner_id: user.id,
        title: title.slice(0, 240),
        description: (body.description ?? "").trim(),
        folder_name: (body.folder_name ?? "General").trim() || "General",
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
