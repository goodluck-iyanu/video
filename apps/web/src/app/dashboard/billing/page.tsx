"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { DashboardShell } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { apiFetch, formatNairaMinor } from "@/lib/api";
import { getFreshToken } from "@/lib/auth";

interface Plan {
  code: string;
  name: string;
  currency: string;
  price_monthly_minor: number;
  price_annual_minor: number;
  monthly_credits: number;
}

interface Pack {
  code: string;
  name: string;
  credits: number;
  amount_minor: number;
  currency: string;
}

interface LedgerTx {
  id: string;
  delta: number;
  balance_after: number;
  tx_type: string;
  reason: string;
  created_at: string;
}

export default function BillingPage() {
  const router = useRouter();
  const [available, setAvailable] = useState(0);
  const [reserved, setReserved] = useState(0);
  const [transactions, setTransactions] = useState<LedgerTx[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [packs, setPacks] = useState<Pack[]>([]);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [msg, setMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const token = await getFreshToken();
    if (!token) {
      router.push("/login");
      return;
    }
    const [bal, planList, packList] = await Promise.all([
      apiFetch<{ available_credits: number; reserved_credits: number; transactions: LedgerTx[] }>(
        "/credits/balance",
        { token }
      ),
      apiFetch<Plan[]>("/plans"),
      apiFetch<Pack[]>("/credits/packs"),
    ]);
    setAvailable(bal.available_credits);
    setReserved(bal.reserved_credits);
    setTransactions(bal.transactions);
    setPlans(planList.filter((p) => p.code !== "free"));
    setPacks(packList);
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await getFreshToken();
      const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      const ref = params?.get("reference");
      if (token && ref) {
        await apiFetch(`/payments/verify/${encodeURIComponent(ref)}`, { token });
        if (!cancelled) {
          setMsg("Payment verified and credits added.");
          window.history.replaceState({}, "", "/dashboard/billing");
          await loadAll();
        }
        return;
      }
      await loadAll();
    })().catch((err) => {
      if (!cancelled) setMsg(err instanceof Error ? err.message : "Failed to load billing details");
    });
    return () => {
      cancelled = true;
    };
  }, [loadAll]);

  const startPaystackCheckout = async (payload: Record<string, string>) => {
    const token = await getFreshToken();
    if (!token) return;
    setMsg(null);
    try {
      const res = await apiFetch<{ authorization_url: string; reference: string }>(
        "/payments/initialize",
        {
          method: "POST",
          token,
          body: JSON.stringify(payload),
        }
      );
      window.location.href = res.authorization_url;
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Payment initialization failed");
    }
  };

  return (
    <DashboardShell creditsAvailable={available}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold">Credits & Billing</h1>
          <div className="flex items-center gap-2 rounded-lg border border-border bg-surface p-1 text-xs">
            <button
              type="button"
              onClick={() => setBillingCycle("monthly")}
              className={`rounded px-3 py-1 ${billingCycle === "monthly" ? "bg-accent text-accent-fg" : ""}`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle("annual")}
              className={`rounded px-3 py-1 ${billingCycle === "annual" ? "bg-accent text-accent-fg" : ""}`}
            >
              Annual
            </button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <p className="text-xs text-fg-muted">Available Credits</p>
            <p className="mt-1 font-mono text-3xl font-semibold">{available}</p>
          </Card>
          <Card>
            <p className="text-xs text-fg-muted">Reserved (In-Flight Jobs)</p>
            <p className="mt-1 font-mono text-3xl font-semibold">{reserved}</p>
          </Card>
        </div>

        {msg && <p className="text-sm text-danger">{msg}</p>}

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Subscription Plans (Paystack)</h2>
          <div className="grid gap-4 md:grid-cols-3">
            {plans.map((p) => {
              const price = billingCycle === "annual" ? p.price_annual_minor : p.price_monthly_minor;
              return (
                <Card key={p.code} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{p.name}</span>
                    <Badge tone="accent">{p.monthly_credits} credits/mo</Badge>
                  </div>
                  <p className="font-mono text-xl font-semibold">
                    {formatNairaMinor(price, p.currency)}
                  </p>
                  <Button
                    className="w-full"
                    onClick={() =>
                      startPaystackCheckout({
                        purpose: "subscription",
                        plan_code: p.code,
                        billing_cycle: billingCycle,
                      })
                    }
                  >
                    Subscribe with Paystack
                  </Button>
                </Card>
              );
            })}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">One-Time Credit Top-Ups</h2>
          <div className="grid gap-4 md:grid-cols-3">
            {packs.map((pk) => (
              <Card key={pk.code} className="space-y-3">
                <p className="font-semibold">{pk.name}</p>
                <p className="font-mono text-lg">{formatNairaMinor(pk.amount_minor, pk.currency)}</p>
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => startPaystackCheckout({ purpose: "credit_topup", pack_code: pk.code })}
                >
                  Buy {pk.credits} Credits
                </Button>
              </Card>
            ))}
          </div>
        </section>

        <Card>
          <h2 className="text-lg font-semibold">Credit Transaction Ledger</h2>
          <ul className="mt-4 divide-y divide-border text-sm">
            {transactions.map((t) => (
              <li key={t.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-medium">{t.reason}</p>
                  <p className="text-xs text-fg-muted">{t.tx_type}</p>
                </div>
                <span className={`font-mono font-semibold ${t.delta >= 0 ? "text-success" : "text-warning"}`}>
                  {t.delta >= 0 ? `+${t.delta}` : t.delta} (Bal: {t.balance_after})
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </DashboardShell>
  );
}
