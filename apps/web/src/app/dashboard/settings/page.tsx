"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { DashboardShell } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import { getFreshToken } from "@/lib/auth";

export default function SettingsPage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [currency, setCurrency] = useState("NGN");
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await getFreshToken();
      if (!token) {
        if (!cancelled) router.push("/login");
        return;
      }
      const res = await apiFetch<{
        profile: {
          display_name: string;
          timezone: string;
          preferred_currency: string;
          marketing_opt_in: boolean;
        };
      }>("/me", { token });
      if (!cancelled) {
        setDisplayName(res.profile.display_name);
        setTimezone(res.profile.timezone);
        setCurrency(res.profile.preferred_currency);
        setMarketingOptIn(res.profile.marketing_opt_in);
      }
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getFreshToken();
    if (!token) return;
    await apiFetch("/me", {
      method: "PATCH",
      token,
      body: JSON.stringify({
        display_name: displayName,
        timezone,
        preferred_currency: currency,
        marketing_opt_in: marketingOptIn,
      }),
    });
    setSavedMsg("Account settings saved.");
  };

  return (
    <DashboardShell>
      <div className="mx-auto max-w-2xl space-y-6">
        <h1 className="text-2xl font-semibold">Account Settings</h1>
        <Card>
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label htmlFor="set-name" className="block text-sm font-medium">Display Name</label>
              <input
                id="set-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="set-tz" className="block text-sm font-medium">Time Zone</label>
                <input
                  id="set-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="set-curr" className="block text-sm font-medium">Preferred Currency</label>
                <select
                  id="set-curr"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
                >
                  <option value="NGN">Nigerian Naira (NGN)</option>
                  <option value="USD">US Dollar (USD)</option>
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-fg-muted">
              <input
                type="checkbox"
                checked={marketingOptIn}
                onChange={(e) => setMarketingOptIn(e.target.checked)}
              />
              Receive optional product release updates (no unsolicited marketing).
            </label>
            <Button type="submit">Save Preferences</Button>
            {savedMsg && <p className="text-sm text-success">{savedMsg}</p>}
          </form>
        </Card>
      </div>
    </DashboardShell>
  );
}
