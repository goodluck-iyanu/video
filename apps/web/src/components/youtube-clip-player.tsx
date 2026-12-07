"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Pause, Play, Repeat, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface CaptionSegment {
  id: string;
  start_ms: number;
  end_ms: number;
  text: string;
}

interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        elementId: string,
        options: {
          videoId: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: () => void;
            onStateChange?: (event: { data: number }) => void;
          };
        }
      ) => YTPlayer;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (!ytApiPromise) {
    ytApiPromise = new Promise<void>((resolve) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve();
      };
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        script.async = true;
        document.head.appendChild(script);
      } else {
        const check = setInterval(() => {
          if (window.YT?.Player) {
            clearInterval(check);
            resolve();
          }
        }, 100);
      }
    });
  }
  return ytApiPromise;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function YouTubeClipPlayer({
  youtubeId,
  startMs,
  endMs,
  aspectRatio,
  cropOffsetPct,
  subtitlePreset,
  segments,
}: {
  youtubeId: string;
  startMs: number;
  endMs: number;
  aspectRatio: "9:16" | "16:9" | "1:1";
  cropOffsetPct: number;
  subtitlePreset: string;
  segments: CaptionSegment[];
}) {
  const reactId = useId().replace(/:/g, "_");
  const containerId = `yt_clip_${reactId}`;
  const playerRef = useRef<YTPlayer | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [loopClip, setLoopClip] = useState(true);
  const [currentMs, setCurrentMs] = useState(startMs);

  const startSec = Math.max(0, startMs / 1000);
  const endSec = Math.max(startSec + 1, endMs / 1000);

  useEffect(() => {
    let mounted = true;
    setReady(false);
    setPlaying(false);
    setCurrentMs(startMs);

    loadYouTubeIframeApi().then(() => {
      if (!mounted || !window.YT?.Player) return;
      playerRef.current?.destroy();
      playerRef.current = new window.YT.Player(containerId, {
        videoId: youtubeId,
        playerVars: {
          start: Math.floor(startSec),
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          controls: 1,
        },
        events: {
          onReady: () => {
            if (!mounted) return;
            setReady(true);
            playerRef.current?.seekTo(startSec, true);
          },
          onStateChange: (ev) => {
            if (!mounted) return;
            setPlaying(ev.data === 1);
          },
        },
      });
    });

    return () => {
      mounted = false;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, [containerId, youtubeId]);

  useEffect(() => {
    if (!ready || !playerRef.current) return;
    setCurrentMs(startMs);
    playerRef.current.seekTo(startSec, true);
  }, [ready, startMs, startSec, endMs]);

  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      const tSec = Number(p.getCurrentTime?.() ?? startSec);
      const tMs = Math.round(tSec * 1000);
      setCurrentMs(tMs);
      if (playing && tSec >= endSec) {
        if (loopClip) {
          p.seekTo(startSec, true);
          p.playVideo();
        } else {
          p.pauseVideo();
        }
      }
    }, 150);
    return () => clearInterval(timer);
  }, [ready, playing, loopClip, startSec, endSec]);

  const activeCaption = useMemo(() => {
    return (
      segments.find((s) => currentMs >= s.start_ms && currentMs <= s.end_ms) ??
      segments.find((s) => s.start_ms >= startMs && s.end_ms <= endMs)
    );
  }, [segments, currentMs, startMs, endMs]);

  const clampedPct = Math.min(100, Math.max(0, cropOffsetPct));
  const frameStyle = useMemo<React.CSSProperties>(() => {
    if (aspectRatio === "9:16") {
      const widthPct = (256 / 81) * 100; // 316.05% so 16:9 covers full 9:16 height
      const maxShift = (1 - 81 / 256) * 100;
      const shift = (clampedPct / 100) * maxShift;
      return {
        width: `${widthPct.toFixed(2)}%`,
        height: "100%",
        transform: `translateX(-${shift.toFixed(2)}%)`,
      };
    }
    if (aspectRatio === "1:1") {
      const widthPct = (16 / 9) * 100; // 177.78%
      const maxShift = (1 - 9 / 16) * 100;
      const shift = (clampedPct / 100) * maxShift;
      return {
        width: `${widthPct.toFixed(2)}%`,
        height: "100%",
        transform: `translateX(-${shift.toFixed(2)}%)`,
      };
    }
    return { width: "100%", height: "100%" };
  }, [aspectRatio, clampedPct]);

  const viewportClass =
    aspectRatio === "9:16"
      ? "mx-auto w-[250px] sm:w-[280px] aspect-[9/16]"
      : aspectRatio === "1:1"
        ? "mx-auto w-[320px] sm:w-[360px] aspect-square"
        : "w-full aspect-video";

  const captionStyleClass =
    subtitlePreset === "karaoke"
      ? "bg-yellow-400 text-black font-extrabold uppercase tracking-tight"
      : subtitlePreset === "clean"
        ? "bg-black/75 text-white font-medium"
        : subtitlePreset === "podcast"
          ? "bg-surface/95 text-fg border border-accent font-semibold"
          : "bg-black/85 text-white font-bold uppercase tracking-wide";

  const togglePlay = () => {
    const p = playerRef.current;
    if (!p || !ready) return;
    if (playing) {
      p.pauseVideo();
    } else {
      const t = p.getCurrentTime();
      if (t < startSec || t >= endSec) {
        p.seekTo(startSec, true);
      }
      p.playVideo();
    }
  };

  const restartClip = () => {
    const p = playerRef.current;
    if (!p || !ready) return;
    p.seekTo(startSec, true);
    p.playVideo();
  };

  const clipElapsed = Math.max(0, Math.min(endSec - startSec, currentMs / 1000 - startSec));
  const clipDuration = Math.max(1, endSec - startSec);

  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-black/95 p-3">
        <div className={`relative overflow-hidden rounded-lg border border-white/15 bg-black ${viewportClass}`}>
          <div style={frameStyle} className="relative h-full">
            <div id={containerId} className="h-full w-full" />
          </div>
          {activeCaption && (
            <div className="pointer-events-none absolute inset-x-3 bottom-10 flex justify-center">
              <span className={`rounded-md px-2.5 py-1 text-center text-xs shadow-lg ${captionStyleClass}`}>
                {activeCaption.text}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-xs">
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={togglePlay} disabled={!ready}>
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}{" "}
            {playing ? "Pause" : "Play Clip"}
          </Button>
          <Button size="sm" variant="ghost" onClick={restartClip} disabled={!ready}>
            <RotateCcw className="h-3.5 w-3.5" /> Restart
          </Button>
          <button
            type="button"
            onClick={() => setLoopClip((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] ${
              loopClip ? "border-accent bg-accent/15 text-accent" : "border-border text-fg-muted"
            }`}
          >
            <Repeat className="h-3 w-3" /> Loop
          </button>
        </div>
        <span className="font-mono text-[11px] text-fg-muted">
          {formatClock(clipElapsed)} / {formatClock(clipDuration)} ({aspectRatio} • Crop {clampedPct}%)
        </span>
      </div>
    </div>
  );
}
