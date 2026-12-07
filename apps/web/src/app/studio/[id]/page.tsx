"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Download, Play, Redo2, Save, Sparkles, Undo2, Upload, Video as VideoIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { VideoImporter } from "@/components/video-importer";
import { apiFetch } from "@/lib/api";
import { getFreshToken } from "@/lib/auth";
import { renderMp4ClipInBrowser } from "@/lib/browser-ffmpeg";
import { extractYouTubeVideoId } from "@/lib/youtube";

interface ClipEditState {
  title: string;
  start_ms: number;
  end_ms: number;
  aspect_ratio: "9:16" | "16:9" | "1:1";
  editing_style: string;
  subtitle_preset: string;
  crop_mode: "auto" | "manual";
  manual_x_pct: number;
  noise_reduction: boolean;
  normalize_audio: boolean;
}

interface Candidate {
  id: string;
  title: string;
  topic: string;
  reason: string;
  start_ms: number;
  end_ms: number;
  composite_score: number;
  suggested_aspect_ratio: "9:16" | "16:9" | "1:1";
}

interface Segment {
  id: string;
  speaker_label: string;
  start_ms: number;
  end_ms: number;
  text: string;
  is_user_edited: boolean;
}

export default function StudioWorkspacePage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const router = useRouter();

  const [projectTitle, setProjectTitle] = useState("Project Studio");
  const [videoId, setVideoId] = useState<string | null>(null);
  const [sourceType, setSourceType] = useState<string | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [transcriptId, setTranscriptId] = useState<string | null>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState<number>(0);
  const [renderedClips, setRenderedClips] = useState<
    Array<{ id: string; title: string; url: string; sizeBytes: number; startMs: number; endMs: number; aspectRatio: string }>
  >([]);
  const [srtContent, setSrtContent] = useState<string | null>(null);

  const [editState, setEditState] = useState<ClipEditState>({
    title: "Untitled Clip",
    start_ms: 0,
    end_ms: 30000,
    aspect_ratio: "9:16",
    editing_style: "clean_professional",
    subtitle_preset: "bold_creator",
    crop_mode: "auto",
    manual_x_pct: 50,
    noise_reduction: true,
    normalize_audio: true,
  });
  const [undoStack, setUndoStack] = useState<ClipEditState[]>([]);
  const [redoStack, setRedoStack] = useState<ClipEditState[]>([]);

  const [durationPreset, setDurationPreset] = useState("60s");
  const [resolution, setResolution] = useState("1080p");
  const [exportPreset, setExportPreset] = useState("tiktok");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const pushState = (next: ClipEditState) => {
    setUndoStack((prev) => [...prev.slice(-19), editState]);
    setRedoStack([]);
    setEditState(next);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, editState]);
    setEditState(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, editState]);
    setEditState(next);
  };

  const loadVideoAssets = useCallback(async (vid: string, meta?: { source_type?: string; source_url?: string; localFile?: File }) => {
    const token = await getFreshToken();
    if (!token) return;
    setVideoId(vid);
    if (meta?.source_type) setSourceType(meta.source_type);
    if (meta?.source_url) setSourceUrl(meta.source_url);
    if (meta?.localFile) {
      setLocalFile(meta.localFile);
      setMediaUrl(URL.createObjectURL(meta.localFile));
    }
    const [candList, trData, mediaInfo] = await Promise.all([
      apiFetch<Candidate[]>(`/videos/${vid}/candidates`, { token }).catch(() => []),
      apiFetch<{ transcript: { id: string } | null; segments: Segment[] }>(
        `/videos/${vid}/transcript`,
        { token }
      ).catch(() => ({ transcript: null, segments: [] })),
      apiFetch<{ media_url: string | null; source_type: string; source_url: string | null }>(
        `/videos/${vid}/media`,
        { token }
      ).catch(() => null),
    ]);
    if (mediaInfo) {
      setSourceType((prev) => prev ?? mediaInfo.source_type);
      setSourceUrl((prev) => prev ?? mediaInfo.source_url);
      if (!meta?.localFile && mediaInfo.media_url) {
        setMediaUrl(mediaInfo.media_url);
      }
    }
    setCandidates(candList);
    setTranscriptId(trData.transcript?.id ?? null);
    setSegments(trData.segments);
    if (candList.length > 0) {
      const top = candList[0];
      setEditState((prev) => ({
        ...prev,
        title: top.title,
        start_ms: top.start_ms,
        end_ms: top.end_ms,
        aspect_ratio: top.suggested_aspect_ratio,
      }));
    }
  }, []);

  const loadWorkspace = useCallback(async () => {
    const token = await getFreshToken();
    if (!token) {
      router.push("/login");
      return;
    }
    const proj = await apiFetch<{
      title: string;
      videos?: Array<{ id: string; source_type: string; source_url: string | null; original_filename: string }>;
    }>(`/projects/${projectId}`, { token });
    setProjectTitle(proj.title);

    const latestVideo = proj.videos?.[0];
    if (latestVideo) {
      setSourceType(latestVideo.source_type);
      setSourceUrl(latestVideo.source_url);
    }

    const clips = await apiFetch<Array<{ id: string; video_id: string; title: string; start_ms: number; end_ms: number; aspect_ratio: "9:16" | "16:9" | "1:1"; editing_style: string }>>(
      `/projects/${projectId}/clips`,
      { token }
    );
    if (clips.length > 0) {
      const c = clips[0];
      setActiveClipId(c.id);
      await loadVideoAssets(c.video_id);
      setEditState((prev) => ({
        ...prev,
        title: c.title,
        start_ms: c.start_ms,
        end_ms: c.end_ms,
        aspect_ratio: c.aspect_ratio,
        editing_style: c.editing_style,
      }));
    } else if (latestVideo) {
      await loadVideoAssets(latestVideo.id, {
        source_type: latestVideo.source_type,
        source_url: latestVideo.source_url ?? undefined,
      });
    }
  }, [loadVideoAssets, projectId, router]);

  useEffect(() => {
    loadWorkspace().catch(() => {});
  }, [loadWorkspace]);

  const runAnalysis = async (targetVideoId?: string) => {
    const vid = targetVideoId ?? videoId;
    if (!vid) return;
    const token = await getFreshToken();
    if (!token) return;
    setAnalyzing(true);
    setStatusMessage("Gemini AI is watching the video and extracting viral clip timestamps...");
    try {
      const res = await apiFetch<{
        status: string;
        credits_reserved: number;
        model?: string;
        candidates_count?: number;
        auto_clip_id?: string | null;
      }>(`/videos/${vid}/analyze`, {
        method: "POST",
        token,
        body: JSON.stringify({
          target_duration_preset: durationPreset,
          editing_style: editState.editing_style,
          target_platform: exportPreset,
        }),
      });
      if (res.auto_clip_id) {
        setActiveClipId(res.auto_clip_id);
      }
      setStatusMessage(
        res.status === "completed"
          ? `AI clipping complete via ${res.model ?? "Gemini"} (${res.candidates_count ?? 0} highlight clips ready).`
          : `Analysis ${res.status} (${res.credits_reserved} credits reserved).`
      );
      await loadVideoAssets(vid);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "AI video analysis failed.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleVideoImported = async (
    vid: string,
    meta?: { source_type?: string; source_url?: string; localFile?: File }
  ) => {
    await loadVideoAssets(vid, meta);
    if (meta?.source_type === "youtube" || meta?.source_type === "upload") {
      await runAnalysis(vid);
    }
  };

  const saveOrCreateClip = async () => {
    const token = await getFreshToken();
    if (!token || !videoId) return;
    if (!activeClipId) {
      const created = await apiFetch<{ id: string }>(`/projects/${projectId}/clips`, {
        method: "POST",
        token,
        body: JSON.stringify({
          video_id: videoId,
          title: editState.title,
          start_ms: editState.start_ms,
          end_ms: editState.end_ms,
          aspect_ratio: editState.aspect_ratio,
          editing_style: editState.editing_style,
        }),
      });
      setActiveClipId(created.id);
      setStatusMessage("Clip created and saved.");
    } else {
      await apiFetch(`/clips/${activeClipId}`, {
        method: "PATCH",
        token,
        body: JSON.stringify({
          title: editState.title,
          start_ms: editState.start_ms,
          end_ms: editState.end_ms,
          aspect_ratio: editState.aspect_ratio,
          editing_style: editState.editing_style,
          crop_mode: editState.crop_mode,
          crop_keyframes: [{ t_ms: editState.start_ms, x_pct: editState.manual_x_pct }],
          subtitle_style: { preset: editState.subtitle_preset },
          audio_settings: {
            noise_reduction: editState.noise_reduction,
            normalize_audio: editState.normalize_audio,
          },
        }),
      });
      setStatusMessage("Editing progress saved.");
    }
  };

  const triggerRender = async (override?: {
    id?: string;
    title: string;
    start_ms: number;
    end_ms: number;
    aspect_ratio: "9:16" | "16:9" | "1:1";
  }) => {
    const token = await getFreshToken();
    if (!token || !videoId) return;
    const clipSpec = override ?? editState;
    setRendering(true);
    setRenderProgress(0);
    try {
      let targetClipId = activeClipId;
      if (!targetClipId) {
        const created = await apiFetch<{ id: string }>(`/projects/${projectId}/clips`, {
          method: "POST",
          token,
          body: JSON.stringify({
            video_id: videoId,
            title: clipSpec.title,
            start_ms: clipSpec.start_ms,
            end_ms: clipSpec.end_ms,
            aspect_ratio: clipSpec.aspect_ratio,
            editing_style: editState.editing_style,
          }),
        });
        targetClipId = created.id;
        setActiveClipId(created.id);
      } else if (!override) {
        await saveOrCreateClip();
      }

      const res = await apiFetch<{
        job_id: string;
        status: string;
        srt_content?: string;
        message?: string;
      }>(`/clips/${targetClipId}/render`, {
        method: "POST",
        token,
        body: JSON.stringify({ resolution, codec: "h264", export_preset: exportPreset }),
      });
      if (res.srt_content) {
        setSrtContent(res.srt_content);
      }

      const mp4Source = localFile ?? mediaUrl;
      if (mp4Source) {
        setStatusMessage(`Rendering "${clipSpec.title}" as MP4 in your browser (FFmpeg)...`);
        const mp4 = await renderMp4ClipInBrowser({
          source: mp4Source,
          startMs: clipSpec.start_ms,
          endMs: clipSpec.end_ms,
          aspectRatio: clipSpec.aspect_ratio,
          cropOffsetPct: editState.manual_x_pct,
          onProgress: (pct) => setRenderProgress(pct),
        });
        setRenderedClips((prev) => [
          {
            id: override?.id ?? `edited-${Date.now()}`,
            title: clipSpec.title,
            url: mp4.url,
            sizeBytes: mp4.sizeBytes,
            startMs: clipSpec.start_ms,
            endMs: clipSpec.end_ms,
            aspectRatio: clipSpec.aspect_ratio,
          },
          ...prev,
        ]);
        setStatusMessage(`MP4 ready: "${clipSpec.title}" (${(mp4.sizeBytes / (1024 * 1024)).toFixed(2)} MB).`);
      } else {
        setStatusMessage(res.message || `Render job ${res.job_id.slice(0, 8)} status: ${res.status}`);
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setRendering(false);
    }
  };

  const downloadMp4Item = (url: string, clipTitle: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = `${clipTitle.replace(/[^a-z0-9-_]+/gi, "_").toLowerCase() || "clip"}.mp4`;
    a.click();
  };

  const downloadSrt = () => {
    if (!srtContent) return;
    const blob = new Blob([srtContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${editState.title.replace(/[^a-z0-9-_]+/gi, "_").toLowerCase() || "clip"}.srt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSegmentBlur = async (segId: string, newText: string) => {
    const token = await getFreshToken();
    if (!token || !transcriptId) return;
    await apiFetch(`/transcripts/${transcriptId}/segments/${segId}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ text: newText }),
    });
    setStatusMessage("Transcript edit saved.");
  };

  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-6 py-3">
        <div className="flex items-center gap-3">
          <Link href="/dashboard/projects" className="text-fg-muted hover:text-fg">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h1 className="text-base font-semibold">{projectTitle}</h1>
          <Badge tone="accent">{editState.aspect_ratio}</Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={handleUndo} disabled={undoStack.length === 0}>
            <Undo2 className="h-4 w-4" /> Undo
          </Button>
          <Button size="sm" variant="ghost" onClick={handleRedo} disabled={redoStack.length === 0}>
            <Redo2 className="h-4 w-4" /> Redo
          </Button>
          <Button size="sm" variant="secondary" onClick={saveOrCreateClip} disabled={!videoId}>
            <Save className="h-4 w-4" /> Save
          </Button>
          <Button size="sm" onClick={() => triggerRender()} disabled={!videoId || rendering}>
            <Play className="h-4 w-4" />{" "}
            {rendering ? (renderProgress > 0 ? `Rendering ${renderProgress}%` : "Rendering MP4...") : "Render Edited MP4"}
          </Button>
          {renderedClips[0] && (
            <Button size="sm" variant="secondary" onClick={() => downloadMp4Item(renderedClips[0].url, renderedClips[0].title)}>
              <Download className="h-4 w-4" /> Download Latest MP4
            </Button>
          )}
          {srtContent && (
            <Button size="sm" variant="ghost" onClick={downloadSrt}>
              Download .SRT
            </Button>
          )}
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-6 p-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {!videoId ? (
            <VideoImporter projectId={projectId} onImported={handleVideoImported} />
          ) : (
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">Video Preview & Timeline</h2>
                <Badge tone="neutral">{((editState.end_ms - editState.start_ms) / 1000).toFixed(1)}s</Badge>
              </div>
              {renderedClips.length > 0 ? (
                <div className="space-y-3">
                  {renderedClips.map((rc) => (
                    <div key={`${rc.id}-${rc.url}`} className="space-y-2 rounded-lg border border-success/40 bg-emerald-500/5 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-success">{rc.title}</p>
                          <p className="text-[11px] text-fg-muted">
                            {(rc.startMs / 1000).toFixed(1)}s–{(rc.endMs / 1000).toFixed(1)}s • {rc.aspectRatio} •{" "}
                            {(rc.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                          </p>
                        </div>
                        <Button size="sm" onClick={() => downloadMp4Item(rc.url, rc.title)}>
                          <Download className="h-4 w-4" /> Download MP4
                        </Button>
                      </div>
                      <video src={rc.url} controls className="mx-auto max-h-[380px] w-full rounded-lg bg-black" />
                    </div>
                  ))}
                </div>
              ) : null}
              {(() => {
                const ytId = sourceType === "youtube" && sourceUrl ? extractYouTubeVideoId(sourceUrl) : null;
                if (ytId) {
                  const startSec = Math.max(0, Math.floor(editState.start_ms / 1000));
                  const endSec = Math.max(startSec + 1, Math.ceil(editState.end_ms / 1000));
                  const aspectClass =
                    editState.aspect_ratio === "9:16"
                      ? "mx-auto aspect-[9/16] max-h-[420px]"
                      : editState.aspect_ratio === "1:1"
                        ? "mx-auto aspect-square max-h-[380px]"
                        : "aspect-video w-full";
                  return (
                    <div className="space-y-3">
                      <div className={`${aspectClass} overflow-hidden rounded-lg border border-border bg-black`}>
                        <iframe
                          key={`${ytId}-${startSec}-${endSec}`}
                          src={`https://www.youtube.com/embed/${ytId}?start=${startSec}&end=${endSec}&rel=0&modestbranding=1`}
                          title={editState.title}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          className="h-full w-full"
                        />
                      </div>
                      <p className="text-center text-[11px] text-fg-muted">
                        Playing clip window {startSec}s – {endSec}s ({editState.aspect_ratio})
                      </p>
                      {!localFile && !mediaUrl && (
                        <div className="rounded-lg border border-border bg-surface-elevated p-3 text-xs">
                          <p className="font-medium">Want a downloadable .MP4 file?</p>
                          <p className="mt-1 text-fg-muted">
                            YouTube does not permit server-side MP4 downloads from links. Attach your own video file (.mp4/.mov/.webm) below and click <strong>Render MP4 Clip</strong> to cut and download the real MP4 clip:
                          </p>
                          <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:bg-bg">
                            <Upload className="h-3.5 w-3.5" /> Attach Local Video File
                            <input
                              type="file"
                              accept=".mp4,.mov,.webm,.mkv,.m4v"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) {
                                  setLocalFile(f);
                                  setMediaUrl(URL.createObjectURL(f));
                                  setStatusMessage(`Attached ${f.name}. Click "Render MP4 Clip" to export MP4.`);
                                }
                              }}
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  );
                }
                if (mediaUrl) {
                  return (
                    <div className="space-y-2">
                      <video src={mediaUrl} controls className="max-h-[400px] w-full rounded-lg border border-border bg-black" />
                      <p className="text-center text-[11px] text-fg-muted">
                        Source Video ({editState.aspect_ratio}) • Click &quot;Render MP4 Clip&quot; to cut {(editState.start_ms / 1000).toFixed(1)}s–{(editState.end_ms / 1000).toFixed(1)}s
                      </p>
                    </div>
                  );
                }
                return (
                  <div className="flex aspect-video items-center justify-center rounded-lg border border-border bg-black/80 text-fg-muted">
                    <div className="text-center">
                      <VideoIcon className="mx-auto h-10 w-10" />
                      <p className="mt-2 text-xs">
                        Preview Frame ({editState.aspect_ratio} | Crop X: {editState.manual_x_pct}%)
                      </p>
                    </div>
                  </div>
                );
              })()}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="start-ms" className="block text-xs text-fg-muted">
                    Start Time (seconds): {(editState.start_ms / 1000).toFixed(1)}s
                  </label>
                  <input
                    id="start-ms"
                    type="number"
                    min={0}
                    step={0.5}
                    value={editState.start_ms / 1000}
                    onChange={(e) =>
                      pushState({ ...editState, start_ms: Math.max(0, Number(e.target.value) * 1000) })
                    }
                    className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="end-ms" className="block text-xs text-fg-muted">
                    End Time (seconds): {(editState.end_ms / 1000).toFixed(1)}s
                  </label>
                  <input
                    id="end-ms"
                    type="number"
                    min={1}
                    step={0.5}
                    value={editState.end_ms / 1000}
                    onChange={(e) =>
                      pushState({ ...editState, end_ms: Math.max(1000, Number(e.target.value) * 1000) })
                    }
                    className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
            </Card>
          )}

          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">AI Highlight Candidates</h2>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Duration preset"
                  value={durationPreset}
                  onChange={(e) => setDurationPreset(e.target.value)}
                  className="rounded-md border border-border bg-bg px-2 py-1 text-xs"
                >
                  <option value="15s">15s</option>
                  <option value="30s">30s</option>
                  <option value="45s">45s</option>
                  <option value="60s">60s</option>
                  <option value="90s">90s</option>
                </select>
                <Button size="sm" variant="secondary" onClick={() => runAnalysis()} disabled={!videoId || analyzing}>
                  <Sparkles className="h-4 w-4" /> {analyzing ? "Clipping with AI..." : "Analyze Video"}
                </Button>
              </div>
            </div>
            {candidates.length === 0 ? (
              <p className="text-xs text-fg-muted">
                Upload a video and run AI analysis to inspect ranked highlight suggestions.
              </p>
            ) : (
              <div className="space-y-2">
                {candidates.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg border border-border p-3 transition hover:bg-surface-elevated"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          pushState({
                            ...editState,
                            title: c.title,
                            start_ms: c.start_ms,
                            end_ms: c.end_ms,
                            aspect_ratio: c.suggested_aspect_ratio,
                          })
                        }
                        className="text-left text-sm font-medium hover:text-accent"
                      >
                        {c.title}
                      </button>
                      <div className="flex items-center gap-2">
                        <Badge tone="success">Score {c.composite_score}/10</Badge>
                        {(localFile || mediaUrl) && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={rendering}
                            onClick={() =>
                              triggerRender({
                                id: c.id,
                                title: c.title,
                                start_ms: c.start_ms,
                                end_ms: c.end_ms,
                                aspect_ratio: c.suggested_aspect_ratio,
                              })
                            }
                          >
                            <Download className="h-3.5 w-3.5" /> Export MP4
                          </Button>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 text-xs text-fg-muted">
                      {(c.start_ms / 1000).toFixed(1)}s–{(c.end_ms / 1000).toFixed(1)}s • {c.reason}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-5">
          <Card className="space-y-4">
            <h2 className="font-semibold">Editing & Export Controls</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-fg-muted">Aspect Ratio</label>
                <select
                  value={editState.aspect_ratio}
                  onChange={(e) =>
                    pushState({
                      ...editState,
                      aspect_ratio: e.target.value as "9:16" | "16:9" | "1:1",
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-border bg-bg px-2.5 py-2 text-sm"
                >
                  <option value="9:16">9:16 Vertical (Reels/TikTok)</option>
                  <option value="16:9">16:9 Horizontal</option>
                  <option value="1:1">1:1 Square</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-fg-muted">Editing Style</label>
                <select
                  value={editState.editing_style}
                  onChange={(e) => pushState({ ...editState, editing_style: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-border bg-bg px-2.5 py-2 text-sm"
                >
                  <option value="clean_professional">Clean Professional</option>
                  <option value="podcast_viral">Podcast Viral</option>
                  <option value="educational">Educational</option>
                  <option value="business">Business</option>
                  <option value="documentary">Documentary</option>
                  <option value="cinematic">Cinematic</option>
                  <option value="minimalist">Minimalist</option>
                  <option value="fast_paced_social">Fast-Paced Social</option>
                  <option value="storytelling">Storytelling</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-fg-muted">Subtitle Style</label>
                <select
                  value={editState.subtitle_preset}
                  onChange={(e) => pushState({ ...editState, subtitle_preset: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-border bg-bg px-2.5 py-2 text-sm"
                >
                  <option value="bold_creator">Bold Creator</option>
                  <option value="karaoke">Karaoke Highlight</option>
                  <option value="clean">Clean Minimal</option>
                  <option value="podcast">Podcast</option>
                  <option value="educational">Educational</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-fg-muted">Export Resolution</label>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-bg px-2.5 py-2 text-sm"
                >
                  <option value="720p">720p HD</option>
                  <option value="1080p">1080p Full HD</option>
                  <option value="4k">4K Ultra HD</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-fg-muted">
                Manual Horizontal Crop Offset ({editState.manual_x_pct}%)
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={editState.manual_x_pct}
                onChange={(e) =>
                  pushState({ ...editState, crop_mode: "manual", manual_x_pct: Number(e.target.value) })
                }
                className="mt-1 w-full"
              />
            </div>

            <div className="flex flex-wrap gap-4 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editState.noise_reduction}
                  onChange={(e) => pushState({ ...editState, noise_reduction: e.target.checked })}
                />
                Noise reduction
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editState.normalize_audio}
                  onChange={(e) => pushState({ ...editState, normalize_audio: e.target.checked })}
                />
                Audio loudness normalization
              </label>
            </div>

            <div>
              <label className="block text-xs text-fg-muted">Platform Preset</label>
              <select
                value={exportPreset}
                onChange={(e) => setExportPreset(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-bg px-2.5 py-2 text-sm"
              >
                <option value="tiktok">TikTok</option>
                <option value="instagram_reels">Instagram Reels</option>
                <option value="youtube_shorts">YouTube Shorts</option>
                <option value="facebook_reels">Facebook Reels</option>
                <option value="general_horizontal">General Social (16:9)</option>
              </select>
            </div>

            {statusMessage && <p className="text-xs text-accent">{statusMessage}</p>}
          </Card>

          <Card className="space-y-3">
            <h2 className="font-semibold">Transcript Editor (Pre-Render)</h2>
            {segments.length === 0 ? (
              <p className="text-xs text-fg-muted">
                Transcript segments appear here once speech recognition completes.
              </p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {segments.map((seg) => (
                  <div key={seg.id} className="rounded-lg border border-border p-2">
                    <div className="flex justify-between text-[11px] text-fg-muted">
                      <span>{seg.speaker_label}</span>
                      <span>{(seg.start_ms / 1000).toFixed(1)}s</span>
                    </div>
                    <textarea
                      defaultValue={seg.text}
                      rows={2}
                      onBlur={(e) => handleSegmentBlur(seg.id, e.target.value)}
                      className="mt-1 w-full rounded border border-border bg-bg p-1.5 text-xs"
                    />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </main>
    </div>
  );
}
