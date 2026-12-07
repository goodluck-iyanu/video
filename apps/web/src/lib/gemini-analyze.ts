export interface GeneratedTranscriptSegment {
  speaker_label: string;
  start_ms: number;
  end_ms: number;
  text: string;
}

export interface GeneratedClipCandidate {
  title: string;
  topic: string;
  reason: string;
  start_ms: number;
  end_ms: number;
  composite_score: number;
  suggested_aspect_ratio: "9:16" | "16:9" | "1:1";
  suggested_caption_style: string;
}

export interface GeminiYouTubeAnalysisResult {
  model: string;
  summary: string;
  language: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  transcriptSegments: GeneratedTranscriptSegment[];
  candidates: GeneratedClipCandidate[];
}

function parseJsonPayload(rawText: string): Record<string, unknown> {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error("Gemini returned a non-JSON response.");
  }
}

function durationWindowLabel(preset: string): string {
  switch (preset) {
    case "15s":
      return "10 to 22 seconds";
    case "30s":
      return "20 to 40 seconds";
    case "45s":
      return "35 to 55 seconds";
    case "90s":
      return "65 to 95 seconds";
    default:
      return "40 to 70 seconds";
  }
}

async function callGeminiInteractions(
  apiKey: string,
  model: string,
  videoUri: string,
  promptText: string,
  mimeType?: string
): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  const videoPart: Record<string, string> = { type: "video", uri: videoUri };
  if (mimeType) {
    videoPart.mime_type = mimeType;
  }
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      input: [
        { type: "text", text: promptText },
        videoPart,
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    const error = new Error(`Gemini API ${res.status}: ${errText}`);
    (error as Error & { status?: number }).status = res.status;
    throw error;
  }

  const data = (await res.json()) as {
    usage?: { total_input_tokens?: number; total_output_tokens?: number; total_thought_tokens?: number };
    steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  };

  const outputStep = [...(data.steps ?? [])].reverse().find((s) =>
    Array.isArray(s.content) && s.content.some((c) => typeof c.text === "string" && c.text.trim())
  );
  const text = outputStep?.content?.find((c) => typeof c.text === "string")?.text ?? "";
  if (!text) {
    throw new Error("Gemini returned an empty analysis response.");
  }

  const inputTokens = Number(data.usage?.total_input_tokens ?? 0);
  const outputTokens = Number(data.usage?.total_output_tokens ?? 0) + Number(data.usage?.total_thought_tokens ?? 0);
  return { text, inputTokens, outputTokens };
}

export async function uploadSignedVideoToGeminiFiles(params: {
  signedUrl: string;
  filename: string;
  mimeType?: string;
}): Promise<{ fileUri: string; mimeType: string }> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }

  const downloadRes = await fetch(params.signedUrl);
  if (!downloadRes.ok) {
    throw new Error(`Unable to read uploaded video from storage (${downloadRes.status}).`);
  }
  const contentLen = Number(downloadRes.headers.get("content-length") ?? 0);
  if (contentLen > 90 * 1024 * 1024) {
    throw new Error("Uploaded file exceeds the 90MB serverless analysis limit. Use a YouTube link or smaller file for cloud AI analysis.");
  }

  const buffer = await downloadRes.arrayBuffer();
  const mimeType = params.mimeType || downloadRes.headers.get("content-type") || "video/mp4";

  const uploadRes = await fetch("https://generativelanguage.googleapis.com/upload/v1beta/files", {
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey,
      "X-Goog-Upload-Protocol": "raw",
      "X-Goog-Upload-Command": "upload, finalize",
      "X-Goog-Upload-File-Name": params.filename.slice(0, 120),
      "Content-Type": mimeType,
    },
    body: buffer,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => "");
    throw new Error(`Gemini Files upload failed (${uploadRes.status}): ${errText}`);
  }

  const uploaded = (await uploadRes.json()) as {
    file?: { name?: string; uri?: string; mimeType?: string; state?: string };
  };
  let fileInfo = uploaded.file;
  if (!fileInfo?.name || !fileInfo?.uri) {
    throw new Error("Gemini Files API did not return a file URI.");
  }

  for (let i = 0; i < 15 && fileInfo.state === "PROCESSING"; i += 1) {
    await new Promise((r) => setTimeout(r, 1500));
    const pollRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileInfo.name}`, {
      headers: { "x-goog-api-key": apiKey },
    });
    if (pollRes.ok) {
      fileInfo = (await pollRes.json()) as typeof fileInfo;
    }
  }

  if (fileInfo.state === "FAILED") {
    throw new Error("Gemini Files API failed to process the uploaded video.");
  }

  return { fileUri: fileInfo.uri!, mimeType: fileInfo.mimeType || mimeType };
}

export async function analyzeYouTubeWithGemini(params: {
  youtubeUrl: string;
  mimeType?: string;
  targetDurationPreset: string;
  editingStyle: string;
  targetPlatform: string;
}): Promise<GeminiYouTubeAnalysisResult> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }

  const primaryModel = (process.env.GEMINI_ANALYSIS_MODEL || "gemini-3.8-flash").trim();
  const fallbackModel = (process.env.GEMINI_LITE_MODEL || "gemini-3.5-flash-lite").trim();
  const billingTier = (process.env.GEMINI_BILLING_TIER || "free").trim().toLowerCase();

  const targetAspect = params.targetPlatform === "general_horizontal" ? "16:9" : "9:16";
  const promptText = `You are a senior short-form video editor.
Watch and listen to this YouTube video carefully and identify the 3 to 5 strongest standalone viral clip segments.
Target clip length: ${durationWindowLabel(params.targetDurationPreset)}.
Editing style: ${params.editingStyle}.
Target platform: ${params.targetPlatform}.

Return ONLY valid raw JSON (no markdown, no explanation) matching this exact structure:
{
  "summary": "Brief 1-2 sentence summary of the video",
  "language": "en",
  "transcript_segments": [
    {
      "speaker_label": "Speaker 1",
      "start_ms": 0,
      "end_ms": 8000,
      "text": "Spoken dialogue or key narration at this exact timestamp"
    }
  ],
  "clips": [
    {
      "title": "Punchy short clip title (max 80 chars)",
      "topic": "Short topic label",
      "reason": "Why this moment hooks viewers and stands alone",
      "start_ms": 15000,
      "end_ms": 58000,
      "composite_score": 8.8,
      "suggested_aspect_ratio": "${targetAspect}",
      "suggested_caption_style": "bold_creator"
    }
  ]
}

Rules:
- All timestamps MUST be integers in milliseconds accurately grounded in the actual video.
- Every clip MUST have end_ms > start_ms (at least 5000ms apart).
- transcript_segments MUST cover the key spoken lines inside the suggested clips so captions align cleanly.
- composite_score MUST be a number between 1.0 and 10.0.`;

  const modelsToTry = primaryModel === fallbackModel ? [primaryModel] : [primaryModel, fallbackModel];
  let usedModel = primaryModel;
  let responsePayload: { text: string; inputTokens: number; outputTokens: number } | null = null;
  let lastError: unknown = null;

  for (let i = 0; i < modelsToTry.length; i += 1) {
    const model = modelsToTry[i];
    try {
      usedModel = model;
      responsePayload = await callGeminiInteractions(
        apiKey,
        model,
        params.youtubeUrl,
        promptText,
        params.mimeType
      );
      break;
    } catch (err) {
      lastError = err;
      const status = (err as Error & { status?: number }).status;
      if (i < modelsToTry.length - 1 && (status === 429 || status === 500 || status === 503)) {
        continue;
      }
      throw err;
    }
  }

  if (!responsePayload) {
    throw lastError instanceof Error ? lastError : new Error("Gemini analysis failed.");
  }

  const parsed = parseJsonPayload(responsePayload.text);
  const rawSegments = Array.isArray(parsed.transcript_segments) ? parsed.transcript_segments : [];
  const transcriptSegments: GeneratedTranscriptSegment[] = rawSegments
    .map((item) => {
      const seg = item as Record<string, unknown>;
      const startMs = Math.max(0, Math.round(Number(seg.start_ms ?? 0)));
      const endMs = Math.max(startMs + 500, Math.round(Number(seg.end_ms ?? startMs + 2000)));
      const text = String(seg.text ?? "").trim();
      if (!text) return null;
      return {
        speaker_label: String(seg.speaker_label ?? "Speaker 1").slice(0, 64),
        start_ms: startMs,
        end_ms: endMs,
        text,
      };
    })
    .filter((s): s is GeneratedTranscriptSegment => s !== null);

  const rawClips = Array.isArray(parsed.clips) ? parsed.clips : [];
  const candidates: GeneratedClipCandidate[] = rawClips
    .map((item, idx) => {
      const clip = item as Record<string, unknown>;
      const startMs = Math.max(0, Math.round(Number(clip.start_ms ?? idx * 15000)));
      const endMs = Math.max(startMs + 5000, Math.round(Number(clip.end_ms ?? startMs + 30000)));
      const rawAspect = String(clip.suggested_aspect_ratio ?? targetAspect);
      const aspect: "9:16" | "16:9" | "1:1" =
        rawAspect === "16:9" || rawAspect === "1:1" ? rawAspect : "9:16";
      const score = Math.min(10, Math.max(1, Number(clip.composite_score ?? 8.0)));
      return {
        title: String(clip.title ?? `Highlight Clip ${idx + 1}`).slice(0, 240),
        topic: String(clip.topic ?? "Highlight").slice(0, 120),
        reason: String(clip.reason ?? "Strong standalone hook identified by Gemini AI."),
        start_ms: startMs,
        end_ms: endMs,
        composite_score: Number(score.toFixed(2)),
        suggested_aspect_ratio: aspect,
        suggested_caption_style: String(clip.suggested_caption_style ?? "bold_creator").slice(0, 64),
      };
    })
    .sort((a, b) => b.composite_score - a.composite_score);

  if (candidates.length === 0) {
    throw new Error("Gemini did not return any clip segments for this YouTube video. Make sure the video is public and has clear audio/content.");
  }

  return {
    model: usedModel,
    summary: String(parsed.summary ?? "").trim(),
    language: String(parsed.language ?? "en").slice(0, 16),
    inputTokens: responsePayload.inputTokens,
    outputTokens: responsePayload.outputTokens,
    estimatedCostUsd: billingTier === "free" ? 0 : 0,
    transcriptSegments,
    candidates,
  };
}
