import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function DELETE(req: Request, { params }: { params: Promise<{ kitId: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { kitId } = await params;
    const sb = getSupabaseAdmin();
    const { error } = await sb.from("brand_kits").delete().eq("id", kitId).eq("owner_id", user.id);
    if (error) throw new Error(error.message);
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return errorResponse(err);
  }
}
