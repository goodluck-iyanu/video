"use client";

import type { FFmpeg } from "@ffmpeg/ffmpeg";

let ffmpegInstance: FFmpeg | null = null;
let loadPromise: Promise<FFmpeg> | null = null;

async function getLoadedFFmpeg(onLog?: (msg: string) => void): Promise<FFmpeg> {
  if (ffmpegInstance?.loaded) return ffmpegInstance;
  if (!loadPromise) {
    loadPromise = (async () => {
      const { FFmpeg } = await import("@ffmpeg/ffmpeg");
      const { toBlobURL } = await import("@ffmpeg/util");
      const ffmpeg = new FFmpeg();
      if (onLog) {
        ffmpeg.on("log", ({ message }) => onLog(message));
      }
      const baseURL = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd";
      await ffmpeg.load({
        coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, "text/javascript"),
        wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, "application/wasm"),
      });
      ffmpegInstance = ffmpeg;
      return ffmpeg;
    })().catch((err) => {
      loadPromise = null;
      throw err;
    });
  }
  return loadPromise;
}

export async function renderMp4ClipInBrowser(params: {
  source: File | string;
  startMs: number;
  endMs: number;
  aspectRatio: "9:16" | "16:9" | "1:1";
  cropOffsetPct?: number;
  onProgress?: (pct: number) => void;
}): Promise<{ blob: Blob; url: string; sizeBytes: number }> {
  const { fetchFile } = await import("@ffmpeg/util");
  const ffmpeg = await getLoadedFFmpeg();

  const progressHandler = ({ progress }: { progress: number }) => {
    const pct = Math.min(99, Math.max(0, Math.round(progress * 100)));
    params.onProgress?.(pct);
  };
  ffmpeg.on("progress", progressHandler);

  const inputName =
    params.source instanceof File && params.source.name.includes(".")
      ? `input.${params.source.name.split(".").pop()?.toLowerCase() || "mp4"}`
      : "input.mp4";
  const outputName = "clip_output.mp4";

  try {
    await ffmpeg.writeFile(inputName, await fetchFile(params.source));

    const startSec = Math.max(0, params.startMs / 1000);
    const durationSec = Math.max(1, (params.endMs - params.startMs) / 1000);
    const offset = Math.min(1, Math.max(0, (params.cropOffsetPct ?? 50) / 100)).toFixed(3);

    let vf = "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2";
    if (params.aspectRatio === "9:16") {
      vf = `scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280:(iw-720)*${offset}:(ih-1280)/2`;
    } else if (params.aspectRatio === "1:1") {
      vf = `scale=720:720:force_original_aspect_ratio=increase,crop=720:720:(iw-720)*${offset}:(ih-720)/2`;
    }

    const exitCode = await ffmpeg.exec([
      "-ss",
      startSec.toFixed(2),
      "-t",
      durationSec.toFixed(2),
      "-i",
      inputName,
      "-vf",
      vf,
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "25",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      "-y",
      outputName,
    ]);

    if (exitCode !== 0) {
      // Fallback without re-encoding filter if codec/audio stream fails
      const fastExit = await ffmpeg.exec([
        "-ss",
        startSec.toFixed(2),
        "-t",
        durationSec.toFixed(2),
        "-i",
        inputName,
        "-c",
        "copy",
        "-movflags",
        "+faststart",
        "-y",
        outputName,
      ]);
      if (fastExit !== 0) {
        throw new Error(`FFmpeg clip export failed (exit code ${fastExit}).`);
      }
    }

    const data = await ffmpeg.readFile(outputName);
    const rawBytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
    const safeCopy = new Uint8Array(rawBytes.byteLength);
    safeCopy.set(rawBytes);
    const blob = new Blob([safeCopy.buffer], { type: "video/mp4" });
    const url = URL.createObjectURL(blob);
    params.onProgress?.(100);
    return { blob, url, sizeBytes: blob.size };
  } finally {
    ffmpeg.off("progress", progressHandler);
    await ffmpeg.deleteFile(inputName).catch(() => {});
    await ffmpeg.deleteFile(outputName).catch(() => {});
  }
}
