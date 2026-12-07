import crypto from "crypto";
import { NextResponse } from "next/server";
import { authenticateRequest, errorResponse, getSupabaseAdmin } from "@/lib/server-supabase";
import { canonicalYouTubeUrl, extractYouTubeVideoId, fetchYouTubeOEmbedTitle } from "@/lib/youtube";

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

    if (host.includes("tiktok.com") || host.includes("instagram.com")) {
      return NextResponse.json({
        accepted: false,
        category: "official_integration_required",
        provider: host.includes("tiktok") ? "tiktok" : "instagram",
        reason: "Official platform APIs do not allow downloading third-party videos. Upload your creator file directly or paste a public YouTube link.",
      });
    }

    const sb = getSupabaseAdmin();
    const { data: project } = await sb
      .from("projects")
      .select("id")
      .eq("id", projectId)
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!project) {
      return NextResponse.json({ detail: "Project not found" }, { status: 404 });
    }

    const ytId = extractYouTubeVideoId(rawUrl);
    if (host.includes("youtube.com") || host.includes("youtu.be")) {
      if (!ytId) {
        return NextResponse.json({
          accepted: false,
          category: "invalid_youtube_url",
          provider: "youtube",
          reason: "Could not find a valid YouTube video ID in that URL. Try a link like https://www.youtube.com/watch?v=... or https://youtu.be/...",
        });
      }
      const canonicalUrl = canonicalYouTubeUrl(ytId);
      const oembedTitle = await fetchYouTubeOEmbedTitle(canonicalUrl);
      const displayTitle = (oembedTitle || `YouTube Video (${ytId})`).slice(0, 512);

      const now = new Date().toISOString();
      const videoId = crypto.randomUUID();
      const { error } = await sb.from("videos").insert({
        id: videoId,
        project_id: projectId,
        owner_id: user.id,
        source_type: "youtube",
        source_url: canonicalUrl,
        original_filename: displayTitle,
        rights_attested: true,
        rights_attested_at: now,
        status: "ready",
        created_at: now,
        updated_at: now,
      });
      if (error) throw new Error(error.message);

      return NextResponse.json({
        accepted: true,
        video_id: videoId,
        source_type: "youtube",
        source_url: canonicalUrl,
        title: displayTitle,
        category: "youtube_ai",
        provider: "youtube",
        reason: "Public YouTube video linked. Starting Gemini AI highlight detection.",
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
    const { error } = await sb.from("videos").insert({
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
    if (error) throw new Error(error.message);

    return NextResponse.json({
      accepted: true,
      video_id: videoId,
      source_type: provider,
      source_url: rawUrl,
      category: provider === "url" ? "direct_media" : "cloud_import",
      provider,
      reason: "Authorized import recorded.",
    });
  } catch (err) {
    return errorResponse(err);
  }
}
