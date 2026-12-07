import crypto from "crypto";
import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const user = await authenticateRequest(req);
    const { projectId } = await params;
    const body = (await req.json()) as { url?: string; rights_attested?: boolean };
    if (!body.rights_attested) {
      return NextResponse.json({ detail: "Rights attestation is required before importing media." }, { status: 400 });
    }
    const rawUrl = (body.url ?? "").trim();
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return NextResponse.json({ detail: "Invalid URL" }, { status: 400 });
    }
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== "https:" || host === "localhost" || host.startsWith("127.") || host.startsWith("169.254.")) {
      return NextResponse.json({ detail: "Only public HTTPS URLs are permitted" }, { status: 400 });
    }
    if (host.includes("youtube.com") || host.includes("youtu.be") || host.includes("tiktok.com") || host.includes("instagram.com")) {
      return NextResponse.json({
        accepted: false,
        category: "official_integration_required",
        provider: host.includes("tiktok") ? "tiktok" : host.includes("instagram") ? "instagram" : "youtube",
        reason: "Official platform APIs do not allow downloading third-party videos. Upload your creator file directly or import from Google Drive/Dropbox/OneDrive.",
      });
    }

    const provider = host.includes("drive.google.com")
      ? "gdrive"
      : host.includes("dropbox.com")
        ? "dropbox"
        : host.includes("1drv.ms") || host.includes("onedrive")
          ? "onedrive"
          : "url";

    const now = new Date().toISOString();
    const videoId = crypto.randomUUID();
    const sb = getSupabaseAdmin();
    await sb.from("videos").insert({
      id: videoId,
      project_id: projectId,
      owner_id: user.id,
      source_type: provider,
      source_url: rawUrl,
      original_filename: parsed.pathname.split("/").pop() || "imported-media.mp4",
      rights_attested: true,
      rights_attested_at: now,
      status: "queued_import",
      created_at: now,
      updated_at: now,
    });

    return NextResponse.json({
      accepted: true,
      video_id: videoId,
      category: provider === "url" ? "direct_media" : "cloud_import",
      provider,
      reason: "Authorized import recorded.",
    });
  } catch (err) {
    return errorResponse(err);
  }
}
