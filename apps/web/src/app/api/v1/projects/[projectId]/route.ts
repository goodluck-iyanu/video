import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { projectId } = await params;
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("projects")
      .select("id,title,description,folder_name,status,created_at,updated_at")
      .eq("id", projectId)
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ detail: "Project not found" }, { status: 404 });

    const { data: videos } = await sb
      .from("videos")
      .select("id,source_type,source_url,original_filename,status,created_at")
      .eq("project_id", projectId)
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10);

    return NextResponse.json({ ...data, videos: videos ?? [] });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { projectId } = await params;
    const body = (await req.json()) as { title?: string; description?: string; folder_name?: string; status?: string };
    const sb = getSupabaseAdmin();

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.title !== undefined) updates.title = body.title.trim();
    if (body.description !== undefined) updates.description = body.description.trim();
    if (body.folder_name !== undefined) updates.folder_name = body.folder_name.trim() || "General";
    if (body.status && ["draft", "ready", "archived"].includes(body.status)) updates.status = body.status;

    const { data, error } = await sb
      .from("projects")
      .update(updates)
      .eq("id", projectId)
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .select("id,title,description,folder_name,status,created_at,updated_at")
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ detail: "Project not found" }, { status: 404 });

    const { data: videos } = await sb
      .from("videos")
      .select("id,source_type,source_url,original_filename,status,created_at")
      .eq("project_id", projectId)
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10);

    return NextResponse.json({ ...data, videos: videos ?? [] });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { projectId } = await params;
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("projects")
      .update({ deleted_at: new Date().toISOString(), status: "archived" })
      .eq("id", projectId)
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ detail: "Project not found" }, { status: 404 });
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return errorResponse(err);
  }
}
