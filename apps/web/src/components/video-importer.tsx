"use client";

import React, { useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Link2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import { getFreshToken } from "@/lib/auth";

const ALLOWED_EXT = [".mp4", ".mov", ".webm", ".mkv", ".m4v"];

export function VideoImporter({
  projectId,
  onImported,
}: {
  projectId: string;
  onImported?: (
    videoId: string,
    meta?: { source_type?: string; source_url?: string; localFile?: File }
  ) => void;
}) {
  const [rightsAttested, setRightsAttested] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number>(0);
  const [uploading, setUploading] = useState(false);
  const [importingUrl, setImportingUrl] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  const handleFileSelect = (file: File | null) => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!ALLOWED_EXT.some((ext) => lower.endsWith(ext))) {
      setErrorMsg("Unsupported video format. Please upload MP4, MOV, WebM, or MKV.");
      return;
    }
    setSelectedFile(file);
  };

  const startUpload = async () => {
    if (!selectedFile) return;
    if (!rightsAttested) {
      setErrorMsg("Please confirm you own or have permission to process this video.");
      return;
    }
    const token = await getFreshToken();
    if (!token) return;

    setErrorMsg(null);
    setStatusMsg(null);
    setUploading(true);
    setProgress(0);

    try {
      const initRes = await apiFetch<{
        video_id: string;
        upload_url: string;
        storage_mode: string;
      }>(`/projects/${projectId}/uploads/init`, {
        method: "POST",
        token,
        body: JSON.stringify({
          filename: selectedFile.name,
          content_type: selectedFile.type || "video/mp4",
          size_bytes: selectedFile.size,
          rights_attested: true,
        }),
      });

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhrRef.current = xhr;
        xhr.open("PUT", initRes.upload_url, true);
        if (initRes.storage_mode === "local") {
          xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        }
        xhr.setRequestHeader("Content-Type", selectedFile.type || "video/mp4");
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            setProgress(Math.round((ev.loaded / ev.total) * 100));
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(`Upload failed (${xhr.status}): ${xhr.responseText}`));
        };
        xhr.onerror = () => reject(new Error("Network error during upload."));
        xhr.onabort = () => reject(new Error("Upload cancelled."));
        xhr.send(selectedFile);
      });

      await apiFetch(`/videos/${initRes.video_id}/uploads/complete`, {
        method: "POST",
        token,
        body: JSON.stringify({}),
      });
      setStatusMsg("Upload completed! Starting AI clipping...");
      onImported?.(initRes.video_id, { source_type: "upload", localFile: selectedFile });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      xhrRef.current = null;
    }
  };

  const cancelUpload = () => {
    xhrRef.current?.abort();
  };

  const handleUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rightsAttested) {
      setErrorMsg("Please confirm you own or have permission to process this URL.");
      return;
    }
    const token = await getFreshToken();
    if (!token) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setImportingUrl(true);
    try {
      const res = await apiFetch<{
        accepted: boolean;
        video_id?: string;
        source_type?: string;
        source_url?: string;
        category: string;
        reason: string;
      }>(`/projects/${projectId}/import-url`, {
        method: "POST",
        token,
        body: JSON.stringify({ url: urlInput, rights_attested: true }),
      });
      if (!res.accepted) {
        setErrorMsg(res.reason);
      } else {
        setStatusMsg(res.reason);
        if (res.video_id) {
          onImported?.(res.video_id, {
            source_type: res.source_type,
            source_url: res.source_url ?? urlInput,
          });
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "URL import failed");
    } finally {
      setImportingUrl(false);
    }
  };

  return (
    <Card className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Upload or Import Video</h2>
        <p className="text-xs text-fg-muted">
          Supported formats: MP4, MOV, WebM, MKV. Creator-owned or properly authorized content only.
        </p>
      </div>

      <label className="flex items-start gap-2.5 rounded-lg border border-border bg-surface-elevated p-3 text-xs">
        <input
          type="checkbox"
          checked={rightsAttested}
          onChange={(e) => setRightsAttested(e.target.checked)}
          className="mt-0.5"
        />
        <span>
          I confirm I own the copyright or hold explicit authorization to process this video, audio,
          and visual assets under the Copyright Policy.
        </span>
      </label>

      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleFileSelect(e.dataTransfer.files[0] ?? null);
        }}
        className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border p-8 text-center"
      >
        <Upload className="h-7 w-7 text-fg-muted" />
        <p className="mt-2 text-sm font-medium">
          {selectedFile ? selectedFile.name : "Drag and drop your video here"}
        </p>
        <input
          type="file"
          accept=".mp4,.mov,.webm,.mkv,.m4v"
          onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
          className="mt-3 text-xs"
        />
        {selectedFile && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button onClick={startUpload} disabled={uploading}>
              {uploading ? `Uploading ${progress}%` : "Start Upload"}
            </Button>
            {uploading && (
              <Button variant="danger" size="sm" onClick={cancelUpload}>
                <X className="h-4 w-4" /> Cancel
              </Button>
            )}
          </div>
        )}
        {uploading && (
          <div className="mt-3 h-2 w-full max-w-sm overflow-hidden rounded-full bg-surface-elevated">
            <div className="h-full bg-accent transition-all" style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>

      <form onSubmit={handleUrlImport} className="space-y-2 border-t border-border pt-4">
        <label htmlFor="import-url" className="block text-xs font-medium text-fg-muted">
          Paste a Public YouTube Link (or Google Drive / Dropbox / Direct MP4)
        </label>
        <div className="flex gap-2">
          <input
            id="import-url"
            type="url"
            required
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
            className="flex-1 rounded-lg border border-border bg-bg px-3 py-2 text-sm"
          />
          <Button type="submit" variant="secondary" disabled={importingUrl}>
            <Link2 className="h-4 w-4" /> {importingUrl ? "Importing..." : "Import & Clip"}
          </Button>
        </div>
      </form>

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-red-500/10 p-3 text-xs text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {statusMsg && (
        <div className="flex items-start gap-2 rounded-lg border border-success/30 bg-emerald-500/10 p-3 text-xs text-success">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}
    </Card>
  );
}
