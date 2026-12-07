"use client";

import React, { useCallback, useEffect, useState } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { apiFetch, formatNairaMinor } from "@/lib/api";
import { getFreshToken } from "@/lib/auth";

interface AdminOverview {
  total_users: number;
  active_subscriptions: number;
  verified_revenue_minor: number;
  failed_payments: number;
  total_videos: number;
  total_clips: number;
  ai_cost_usd: number;
  storage_bytes: number;
  queued_jobs: number;
  failed_jobs: number;
  open_tickets: number;
  system_health: string;
}

interface AdminUser {
  id: string;
  email: string;
  role: string;
  status: string;
  available_credits: number;
}

export default function AdminDashboardPage() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [aiModel, setAiModel] = useState("gemini-3.8-flash");
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const loadAdmin = useCallback(async () => {
    const token = await getFreshToken();
    if (!token) {
      setError("Admin authentication required.");
      return;
    }
    const [ov, usr, ai] = await Promise.all([
      apiFetch<AdminOverview>("/admin/overview", { token }),
      apiFetch<AdminUser[]>("/admin/users", { token }),
      apiFetch<{ gemini_analysis_model: string }>("/admin/settings/ai", { token }),
    ]);
    setOverview(ov);
    setUsers(usr);
    setAiModel(ai.gemini_analysis_model);
  }, []);

  useEffect(() => {
    loadAdmin().catch((err) => setError(err instanceof Error ? err.message : "Admin access denied"));
  }, [loadAdmin]);

  const updateAiModel = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getFreshToken();
    if (!token) return;
    await apiFetch("/admin/settings/ai", {
      method: "PATCH",
      token,
      body: JSON.stringify({ gemini_analysis_model: aiModel }),
    });
    setMsg(`Active Gemini analysis model updated to ${aiModel}.`);
  };

  const grantSupportCredits = async (userId: string) => {
    const token = await getFreshToken();
    if (!token) return;
    await apiFetch(`/admin/users/${userId}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ credit_adjustment: 10, adjustment_reason: "Admin console credit grant" }),
    });
    await loadAdmin();
  };

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Admin Operations & Economics</h1>
          <Badge tone="success">{overview?.system_health ?? "restricted"}</Badge>
        </div>

        {error && (
          <Card className="border-danger/40">
            <p className="text-sm text-danger">{error}</p>
          </Card>
        )}

        {overview && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <p className="text-xs text-fg-muted">Users / Active Subs</p>
              <p className="mt-1 font-mono text-xl font-semibold">
                {overview.total_users} / {overview.active_subscriptions}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-fg-muted">Verified Revenue (NGN)</p>
              <p className="mt-1 font-mono text-xl font-semibold">
                {formatNairaMinor(overview.verified_revenue_minor, "NGN")}
              </p>
            </Card>
            <Card>
              <p className="text-xs text-fg-muted">AI API Spend (USD)</p>
              <p className="mt-1 font-mono text-xl font-semibold">${overview.ai_cost_usd.toFixed(4)}</p>
            </Card>
            <Card>
              <p className="text-xs text-fg-muted">Queue / Failed Jobs</p>
              <p className="mt-1 font-mono text-xl font-semibold">
                {overview.queued_jobs} / {overview.failed_jobs}
              </p>
            </Card>
          </div>
        )}

        {overview && (
          <Card>
            <h2 className="text-lg font-semibold">AI Model Configuration</h2>
            <form onSubmit={updateAiModel} className="mt-3 flex flex-wrap items-center gap-3">
              <input
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                className="w-72 rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm"
              />
              <Button type="submit">Update Gemini Model</Button>
            </form>
            {msg && <p className="mt-2 text-xs text-success">{msg}</p>}
          </Card>
        )}

        {users.length > 0 && (
          <Card>
            <h2 className="text-lg font-semibold">Users & Credit Controls</h2>
            <ul className="mt-4 divide-y divide-border text-sm">
              {users.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">{u.email}</p>
                    <p className="text-xs text-fg-muted">
                      Role: {u.role} • Status: {u.status} • Credits: {u.available_credits}
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => grantSupportCredits(u.id)}>
                    +10 Credits
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </DashboardShell>
  );
}
