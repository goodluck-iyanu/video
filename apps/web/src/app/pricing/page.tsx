"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { MarketingFooter, MarketingHeader } from "@/components/marketing-shell";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { apiFetch, formatNairaMinor } from "@/lib/api";

interface Plan {
  code: string;
  name: string;
  currency: string;
  price_monthly_minor: number;
  price_annual_minor: number;
  monthly_credits: number;
  max_upload_mb: number;
  max_duration_sec: number;
  watermark_required: boolean;
  features: Record<string, unknown>;
}

export default function PricingPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [annual, setAnnual] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<Plan[]>("/plans")
      .then(setPlans)
      .catch(() => setError("Live pricing could not be loaded. Start the API server to view configured plans."));
  }, []);

  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-6xl px-6 py-16">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-3xl font-semibold">Transparent Credit-Based Pricing</h1>
            <p className="mt-2 text-sm text-fg-muted">
              Plans are loaded dynamically from the platform configuration and billed via Paystack.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-border bg-surface p-1 text-sm">
            <button
              type="button"
              onClick={() => setAnnual(false)}
              className={`rounded-md px-3 py-1.5 ${!annual ? "bg-accent text-accent-fg" : "text-fg-muted"}`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setAnnual(true)}
              className={`rounded-md px-3 py-1.5 ${annual ? "bg-accent text-accent-fg" : "text-fg-muted"}`}
            >
              Annual (Save 20%)
            </button>
          </div>
        </div>

        {error && (
          <Card className="mt-8 border-warning/40">
            <p className="text-sm text-warning">{error}</p>
          </Card>
        )}

        <div className="mt-10 grid gap-6 md:grid-cols-4">
          {plans.map((p) => {
            const priceMinor = annual ? p.price_annual_minor : p.price_monthly_minor;
            return (
              <Card key={p.code} className="flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold">{p.name}</h2>
                    {p.code === "creator" && <Badge tone="accent">Popular</Badge>}
                  </div>
                  <p className="mt-4 font-mono text-2xl font-semibold">
                    {priceMinor === 0 ? "Free" : formatNairaMinor(priceMinor, p.currency)}
                  </p>
                  <p className="text-xs text-fg-muted">
                    {priceMinor === 0 ? "Starter allowance" : annual ? "per year" : "per month"}
                  </p>
                  <ul className="mt-6 space-y-2 text-sm text-fg-muted">
                    <li>• {p.monthly_credits} credits / month</li>
                    <li>• Max upload: {p.max_upload_mb} MB</li>
                    <li>• Max duration: {Math.round(p.max_duration_sec / 60)} mins</li>
                    <li>• {p.watermark_required ? "Watermarked exports" : "No watermark"}</li>
                    <li>• Max res: {String(p.features.max_resolution ?? "1080p")}</li>
                  </ul>
                </div>
                <Link href="/register" className="mt-6 block">
                  <Button className="w-full" variant={p.code === "creator" ? "primary" : "secondary"}>
                    Choose {p.name}
                  </Button>
                </Link>
              </Card>
            );
          })}
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
