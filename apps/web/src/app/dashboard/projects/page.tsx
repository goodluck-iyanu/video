"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, FolderPlus, Trash2 } from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import { getFreshToken } from "@/lib/auth";

interface Project {
  id: string;
  title: string;
  description: string;
  folder_name: string;
  status: string;
  updated_at: string;
}

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [query, setQuery] = useState("");
  const [title, setTitle] = useState("");
  const [folderName, setFolderName] = useState("General");
  const [error, setError] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    const token = await getFreshToken();
    if (!token) {
      router.push("/login");
      return;
    }
    const qs = query ? `?q=${encodeURIComponent(query)}` : "";
    const list = await apiFetch<Project[]>(`/projects${qs}`, { token });
    setProjects(list);
  }, [query, router]);

  useEffect(() => {
    loadProjects().catch((err) => setError(err instanceof Error ? err.message : "Failed to load"));
  }, [loadProjects]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getFreshToken();
    if (!token || !title.trim()) return;
    await apiFetch("/projects", {
      method: "POST",
      token,
      body: JSON.stringify({ title, folder_name: folderName }),
    });
    setTitle("");
    await loadProjects();
  };

  const handleDuplicate = async (id: string) => {
    const token = await getFreshToken();
    if (!token) return;
    await apiFetch(`/projects/${id}/duplicate`, { method: "POST", token });
    await loadProjects();
  };

  const handleDelete = async (id: string, projTitle: string) => {
    if (!window.confirm(`Delete project "${projTitle}"? This action archives the project.`)) return;
    const token = await getFreshToken();
    if (!token) return;
    await apiFetch(`/projects/${id}`, { method: "DELETE", token });
    await loadProjects();
  };

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold">Projects</h1>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects..."
            className="w-64 rounded-lg border border-border bg-surface px-3 py-2 text-sm"
          />
        </div>

        <Card>
          <form onSubmit={handleCreate} className="flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1">
              <label htmlFor="new-proj-title" className="block text-xs font-medium text-fg-muted">
                Project Title
              </label>
              <input
                id="new-proj-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Founder Podcast Episode 12"
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
              />
            </div>
            <div className="w-44">
              <label htmlFor="new-proj-folder" className="block text-xs font-medium text-fg-muted">
                Folder
              </label>
              <input
                id="new-proj-folder"
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
              />
            </div>
            <Button type="submit">
              <FolderPlus className="h-4 w-4" /> Create Project
            </Button>
          </form>
        </Card>

        {error && <p className="text-sm text-danger">{error}</p>}

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <Card key={p.id} className="flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/studio/${p.id}`} className="text-base font-semibold hover:text-accent">
                    {p.title}
                  </Link>
                  <Badge>{p.status}</Badge>
                </div>
                <p className="mt-1 text-xs text-fg-muted">Folder: {p.folder_name}</p>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-3">
                <Link href={`/studio/${p.id}`}>
                  <Button size="sm" variant="secondary">Open Studio</Button>
                </Link>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Duplicate ${p.title}`}
                    onClick={() => handleDuplicate(p.id)}
                    className="rounded-md p-2 text-fg-muted hover:bg-surface-elevated hover:text-fg"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${p.title}`}
                    onClick={() => handleDelete(p.id, p.title)}
                    className="rounded-md p-2 text-fg-muted hover:bg-surface-elevated hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </DashboardShell>
  );
}
