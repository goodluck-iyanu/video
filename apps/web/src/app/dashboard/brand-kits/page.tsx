"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import { getFreshToken } from "@/lib/auth";

interface BrandKit {
  id: string;
  name: string;
  font_family: string;
  colors: { primary?: string; accent?: string };
}

export default function BrandKitsPage() {
  const [kits, setKits] = useState<BrandKit[]>([]);
  const [name, setName] = useState("");
  const [fontFamily, setFontFamily] = useState("DejaVu Sans");
  const [accentColor, setAccentColor] = useState("#3B82F6");

  const loadKits = useCallback(async () => {
    const token = await getFreshToken();
    if (!token) return;
    setKits(await apiFetch<BrandKit[]>("/brand-kits", { token }));
  }, []);

  useEffect(() => {
    loadKits().catch(() => {});
  }, [loadKits]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getFreshToken();
    if (!token) return;
    await apiFetch("/brand-kits", {
      method: "POST",
      token,
      body: JSON.stringify({
        name,
        font_family: fontFamily,
        colors: { primary: "#FFFFFF", accent: accentColor },
      }),
    });
    setName("");
    await loadKits();
  };

  const handleDelete = async (id: string) => {
    const token = await getFreshToken();
    if (!token) return;
    await apiFetch(`/brand-kits/${id}`, { method: "DELETE", token });
    await loadKits();
  };

  return (
    <DashboardShell>
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Brand Kits</h1>
        <Card>
          <form onSubmit={handleCreate} className="flex flex-wrap items-end gap-3">
            <div className="min-w-[200px] flex-1">
              <label className="block text-xs text-fg-muted">Brand Kit Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Hoberg Client Kit"
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-fg-muted">Font</label>
              <input
                value={fontFamily}
                onChange={(e) => setFontFamily(e.target.value)}
                className="mt-1 rounded-lg border border-border bg-bg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-fg-muted">Accent</label>
              <input
                type="color"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                className="mt-1 h-9 w-16 rounded border border-border bg-bg p-1"
              />
            </div>
            <Button type="submit">Save Brand Kit</Button>
          </form>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {kits.map((k) => (
            <Card key={k.id} className="flex items-center justify-between">
              <div>
                <p className="font-semibold">{k.name}</p>
                <p className="text-xs text-fg-muted">Font: {k.font_family}</p>
              </div>
              <button
                type="button"
                aria-label={`Delete ${k.name}`}
                onClick={() => handleDelete(k.id)}
                className="rounded p-2 text-fg-muted hover:text-danger"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </Card>
          ))}
        </div>
      </div>
    </DashboardShell>
  );
}
