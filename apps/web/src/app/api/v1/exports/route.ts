import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET(req: Request) {
  try {
    const user = await authenticateRequest(req);
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("exported_files")
      .select("id,clip_id,resolution,aspect_ratio,codec,size_bytes,duration_ms,watermarked,download_count,expires_at")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw new Error(error.message);
    return NextResponse.json(data ?? []);
  } catch (err) {
    return errorResponse(err);
  }
}
