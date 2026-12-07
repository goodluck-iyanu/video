import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function GET(req: Request) {
  try {
    const user = await authenticateRequest(req);
    if (!["admin", "super_admin"].includes(user.role)) {
      return NextResponse.json({ detail: "Admin access required" }, { status: 403 });
    }
    const sb = getSupabaseAdmin();
    const [
      { count: totalUsers },
      { count: activeSubs },
      { data: successPayments },
      { count: failedPayments },
      { count: totalVideos },
      { count: totalClips },
      { data: apiUsageRows },
      { data: storageRows },
      { count: queuedJobs },
      { count: failedJobs },
      { count: openTickets },
    ] = await Promise.all([
      sb.from("users").select("id", { count: "exact", head: true }),
      sb.from("subscriptions").select("id", { count: "exact", head: true }).eq("status", "active"),
      sb.from("payments").select("amount_minor").eq("status", "success"),
      sb.from("payments").select("id", { count: "exact", head: true }).eq("status", "failed"),
      sb.from("videos").select("id", { count: "exact", head: true }),
      sb.from("clips").select("id", { count: "exact", head: true }),
      sb.from("api_usage").select("estimated_cost_usd"),
      sb.from("storage_records").select("size_bytes").is("deleted_at", null),
      sb.from("rendering_jobs").select("id", { count: "exact", head: true }).in("status", ["queued", "running"]),
      sb.from("rendering_jobs").select("id", { count: "exact", head: true }).eq("status", "failed"),
      sb.from("support_tickets").select("id", { count: "exact", head: true }).eq("status", "open"),
    ]);

    const revenueMinor = (successPayments ?? []).reduce((s, r) => s + Number(r.amount_minor || 0), 0);
    const aiCost = (apiUsageRows ?? []).reduce((s, r) => s + Number(r.estimated_cost_usd || 0), 0);
    const storageBytes = (storageRows ?? []).reduce((s, r) => s + Number(r.size_bytes || 0), 0);

    return NextResponse.json({
      total_users: totalUsers ?? 0,
      active_subscriptions: activeSubs ?? 0,
      verified_revenue_minor: revenueMinor,
      failed_payments: failedPayments ?? 0,
      total_videos: totalVideos ?? 0,
      total_clips: totalClips ?? 0,
      ai_cost_usd: aiCost,
      storage_bytes: storageBytes,
      queued_jobs: queuedJobs ?? 0,
      failed_jobs: failedJobs ?? 0,
      open_tickets: openTickets ?? 0,
      system_health: "healthy",
    });
  } catch (err) {
    return errorResponse(err);
  }
}
