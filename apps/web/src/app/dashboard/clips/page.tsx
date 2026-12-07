"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import { getFreshToken } from "@/lib/auth";

interface ExportItem {
  id: string;
  resolution: string;
  aspect_ratio: string;
  codec: string;
  size_bytes: number;
  watermarked: boolean;
  download_count: number;
}

export default function SavedClipsPage() {
  const [exportsList, setExportsList] = useState<ExportItem[]>([]);

  const loadExports = useCallback(async () => {
    const token = await getFreshToken();
    if (!token) return;
    setExportsList(await apiFetch<ExportItem[]>("/exports", { token }));
  }, []);

  useEffect(() => {
    loadExports().catch(() => {});
  }, [loadExports]);

  const handleDownload = async (id: string) => {
    const token = await getFreshToken();
    if (!token) return;
    const res = await apiFetch<{ download_url: string }>(`/exports/${id}/download`, { token });
    window.open(res.download_url, "_blank", "noopener,noreferrer");
    await loadExports();
  };

  const handleDelete = async (id: string) => {
    const token = await getFreshToken();
    if (!token) return;
    await apiFetch(`/exports/${id}`, { method: "DELETE", token });
    await loadExports();
  };

  return (
    <DashboardShell>
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Saved Clips & Exports</h1>
        {exportsList.length === 0 ? (
          <Card>
            <p className="text-sm text-fg-muted">No rendered exports yet.</p>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {exportsList.map((e) => (
              <Card key={e.id} className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs">{e.id.slice(0, 8)}</span>
                  <Badge tone={e.watermarked ? "warning" : "success"}>
                    {e.resolution} • {e.aspect_ratio}
                  </Badge>
                </div>
                <p className="text-xs text-fg-muted">
                  Size: {(e.size_bytes / (1024 * 1024)).toFixed(2)} MB • Downloads: {e.download_count}
                </p>
                <div className="flex items-center justify-between">
                  <Button size="sm" onClick={() => handleDownload(e.id)}>
                    <Download className="h-4 w-4" /> Download
                  </Button>
                  <button
                    type="button"
                    aria-label="Delete export"
                    onClick={() => handleDelete(e.id)}
                    className="rounded p-2 text-fg-muted hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
