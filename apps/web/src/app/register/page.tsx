"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MarketingHeader } from "@/components/marketing-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import { setStoredSession } from "@/lib/auth";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";

export default function RegisterPage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreed) {
      setError("You must accept the Terms of Service and Copyright Policy.");
      return;
    }
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      if (supabase) {
        // If server-side SUPABASE_SERVICE_ROLE_KEY is configured, auto-confirm without sending email
        const serverReg = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password, display_name: displayName }),
        });
        const serverData = (await serverReg.json().catch(() => ({}))) as {
          mode?: string;
          error?: string;
        };
        if (!serverReg.ok) {
          throw new Error(serverData.error || "Registration failed");
        }

        if (serverData.mode === "admin_autoconfirmed") {
          const { data: loginData, error: loginErr } = await supabase.auth.signInWithPassword({
            email,
            password,
          });
          if (loginErr || !loginData.session) {
            throw new Error(loginErr?.message ?? "Signed up, please log in.");
          }
          const token = loginData.session.access_token;
          setStoredSession(token, loginData.user?.email ?? email);
          await apiFetch("/auth/sync", { method: "POST", token }).catch(() => {});
          router.push("/dashboard");
          return;
        }

        const redirectTo =
          typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : undefined;
        const { data, error: sbErr } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: displayName },
            emailRedirectTo: redirectTo,
          },
        });
        if (sbErr) {
          if (sbErr.message.toLowerCase().includes("rate limit")) {
            throw new Error(
              "Supabase email rate limit reached. Turn OFF 'Confirm email' in Supabase Dashboard -> Authentication -> Providers -> Email (or add SUPABASE_SERVICE_ROLE_KEY in Vercel) so users can sign in without confirmation emails."
            );
          }
          throw new Error(sbErr.message);
        }
        if (data.session) {
          const token = data.session.access_token;
          setStoredSession(token, data.user?.email ?? email);
          await apiFetch("/auth/sync", { method: "POST", token }).catch(() => {});
          router.push("/dashboard");
        } else {
          setInfoMsg("Check your email inbox to confirm your Supabase account before logging in.");
        }
      } else {
        const res = await apiFetch<{ access_token: string; email: string }>("/auth/dev-token", {
          method: "POST",
          body: JSON.stringify({ email, display_name: displayName }),
        });
        setStoredSession(res.access_token, res.email);
        router.push("/dashboard");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-md px-6 py-16">
        <Card>
          <h1 className="text-2xl font-semibold">Create Account</h1>
          <p className="mt-1 text-sm text-fg-muted">
            Start with Free monthly credits and upgrade anytime via Paystack.
          </p>
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="displayName" className="block text-sm font-medium">Name</label>
              <input
                id="displayName"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="reg-email" className="block text-sm font-medium">Email</label>
              <input
                id="reg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
              />
            </div>
            {isSupabaseConfigured && (
              <div>
                <label htmlFor="reg-password" className="block text-sm font-medium">Password</label>
                <input
                  id="reg-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
                />
              </div>
            )}
            <label className="flex items-start gap-2 text-xs text-fg-muted">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I agree to the{" "}
                <Link href="/legal/terms" className="text-accent hover:underline">Terms</Link> and{" "}
                <Link href="/legal/copyright" className="text-accent hover:underline">Copyright Policy</Link>.
              </span>
            </label>
            {error && <p className="text-sm text-danger">{error}</p>}
            {infoMsg && <p className="text-sm text-success">{infoMsg}</p>}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Creating workspace..." : "Create Account"}
            </Button>
          </form>
        </Card>
      </main>
    </div>
  );
}
