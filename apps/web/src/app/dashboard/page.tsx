"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DashboardShell } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import { getFreshToken } from "@/lib/auth";

interface MeData {
  user: { id: string; email: string; role: string };
  profile: { display_name: string };
  credits: { available: number; reserved: number };
  plan: { code: string; name: string };
  unread_notifications: number;
  storage_used_bytes: number;
}

interface Project {
  id: string;
  title: string;
  folder_name: string;
  status: string;
  updated_at: string;
}

export default function DashboardOverviewPage() {
  const router = useRouter();
  const [me, setMe] = useState<MeData | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await getFreshToken();
      if (!token) {
        if (!cancelled) router.push("/login");
        return;
      }
      const [meRes, projRes] = await Promise.all([
        apiFetch<MeData>("/me", { token }),
        apiFetch<Project[]>("/projects", { token }),
      ]);
      if (!cancelled) {
        setMe(meRes);
        setProjects(projRes);
      }
    })().catch((err) => {
      if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load dashboard");
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <DashboardShell creditsAvailable={me?.credits.available} planName={me?.plan.name}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">
              Welcome{me?.profile.display_name ? `, ${me.profile.display_name}` : ""}
            </h1>
            <p className="text-sm text-fg-muted">
              Manage your long-form video projects, AI clip candidates, and exports.
            </p>
          </div>
          <Link href="/dashboard/projects">
            <Button>New Project & Upload</Button>
          </Link>
        </div>

        {error && (
          <Card className="border-danger/40">
            <p className="text-sm text-danger">{error}</p>
          </Card>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <p className="text-xs text-fg-muted">Available Credits</p>
            <p className="mt-1 font-mono text-2xl font-semibold">{me?.credits.available ?? "—"}</p>
            <p className="mt-1 text-xs text-fg-muted">Reserved: {me?.credits.reserved ?? 0}</p>
          </Card>
          <Card>
            <p className="text-xs text-fg-muted">Subscription Plan</p>
            <p className="mt-1 text-2xl font-semibold">{me?.plan.name ?? "—"}</p>
            <Link href="/dashboard/billing" className="mt-1 inline-block text-xs text-accent hover:underline">
              Manage plan
            </Link>
          </Card>
          <Card>
            <p className="text-xs text-fg-muted">Active Projects</p>
            <p className="mt-1 font-mono text-2xl font-semibold">{projects.length}</p>
          </Card>
          <Card>
            <p className="text-xs text-fg-muted">Storage Consumed</p>
            <p className="mt-1 font-mono text-2xl font-semibold">
              {me ? `${(me.storage_used_bytes / (1024 * 1024)).toFixed(1)} MB` : "—"}
            </p>
          </Card>
        </div>

        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Recent Projects</h2>
            <Link href="/dashboard/projects" className="text-sm text-accent hover:underline">
              View all
            </Link>
          </div>
          {projects.length === 0 ? (
            <p className="mt-4 text-sm text-fg-muted">
              No projects yet. Create your first project to upload or import a video.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-border">
              {projects.slice(0, 5).map((p) => (
                <li key={p.id} className="flex items-center justify-between py-3">
                  <div>
                    <Link href={`/studio/${p.id}`} className="font-medium hover:text-accent">
                      {p.title}
                    </Link>
                    <p className="text-xs text-fg-muted">Folder: {p.folder_name}</p>
                  </div>
                  <Badge tone="neutral">{p.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </DashboardShell>
  );
}
