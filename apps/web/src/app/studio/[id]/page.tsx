"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Play, Redo2, Save, Sparkles, Undo2, Video as VideoIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { VideoImporter } from "@/components/video-importer";
import { apiFetch } from "@/lib/api";
import { getFreshToken } from "@/lib/auth";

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
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [transcriptId, setTranscriptId] = useState<string | null>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);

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

  const loadWorkspace = useCallback(async () => {
    const token = await getFreshToken();
    if (!token) {
      router.push("/login");
      return;
    }
    const proj = await apiFetch<{ title: string }>(`/projects/${projectId}`, { token });
    setProjectTitle(proj.title);
    const clips = await apiFetch<Array<{ id: string; video_id: string; title: string; start_ms: number; end_ms: number; aspect_ratio: "9:16" | "16:9" | "1:1"; editing_style: string }>>(
      `/projects/${projectId}/clips`,
      { token }
    );
    if (clips.length > 0) {
      const c = clips[0];
      setActiveClipId(c.id);
      setVideoId(c.video_id);
      setEditState((prev) => ({
        ...prev,
        title: c.title,
        start_ms: c.start_ms,
        end_ms: c.end_ms,
        aspect_ratio: c.aspect_ratio,
        editing_style: c.editing_style,
      }));
    }
  }, [projectId, router]);

  useEffect(() => {
    loadWorkspace().catch(() => {});
  }, [loadWorkspace]);

  const loadVideoAssets = async (vid: string) => {
    const token = await getFreshToken();
    if (!token) return;
    setVideoId(vid);
    const [candList, trData] = await Promise.all([
      apiFetch<Candidate[]>(`/videos/${vid}/candidates`, { token }).catch(() => []),
      apiFetch<{ transcript: { id: string } | null; segments: Segment[] }>(
        `/videos/${vid}/transcript`,
        { token }
      ).catch(() => ({ transcript: null, segments: [] })),
    ]);
    setCandidates(candList);
    setTranscriptId(trData.transcript?.id ?? null);
    setSegments(trData.segments);
  };

  const runAnalysis = async () => {
    if (!videoId) return;
    const token = await getFreshToken();
    if (!token) return;
    const res = await apiFetch<{ status: string; credits_reserved: number }>(
      `/videos/${videoId}/analyze`,
      {
        method: "POST",
        token,
        body: JSON.stringify({
          target_duration_preset: durationPreset,
          editing_style: editState.editing_style,
          target_platform: exportPreset,
        }),
      }
    );
    setStatusMessage(`Analysis ${res.status} (${res.credits_reserved} credits reserved).`);
    await loadVideoAssets(videoId);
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

  const triggerRender = async () => {
    const token = await getFreshToken();
    if (!token || !activeClipId) return;
    const res = await apiFetch<{ job_id: string; status: string }>(`/clips/${activeClipId}/render`, {
      method: "POST",
      token,
      body: JSON.stringify({ resolution, codec: "h264", export_preset: exportPreset }),
    });
    setStatusMessage(`Render job ${res.job_id.slice(0, 8)} status: ${res.status}`);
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
          <Button size="sm" onClick={triggerRender} disabled={!activeClipId}>
            <Play className="h-4 w-4" /> Render Export
          </Button>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-6 p-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {!videoId ? (
            <VideoImporter projectId={projectId} onImported={loadVideoAssets} />
          ) : (
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">Video Preview & Timeline</h2>
                <Badge tone="neutral">{((editState.end_ms - editState.start_ms) / 1000).toFixed(1)}s</Badge>
              </div>
              <div className="flex aspect-video items-center justify-center rounded-lg border border-border bg-black/80 text-fg-muted">
                <div className="text-center">
                  <VideoIcon className="mx-auto h-10 w-10" />
                  <p className="mt-2 text-xs">
                    Preview Frame ({editState.aspect_ratio} | Crop X: {editState.manual_x_pct}%)
                  </p>
                </div>
              </div>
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
                <Button size="sm" variant="secondary" onClick={runAnalysis} disabled={!videoId}>
                  <Sparkles className="h-4 w-4" /> Analyze Video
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
                  <button
                    key={c.id}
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
                    className="w-full rounded-lg border border-border p-3 text-left hover:bg-surface-elevated"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">{c.title}</span>
                      <Badge tone="success">Score {c.composite_score}/10</Badge>
                    </div>
                    <p className="mt-1 text-xs text-fg-muted">{c.reason}</p>
                  </button>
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
