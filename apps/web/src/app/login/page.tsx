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

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      if (supabase) {
        const { data, error: sbErr } = await supabase.auth.signInWithPassword({ email, password });
        if (sbErr || !data.session) {
          if (sbErr?.message?.toLowerCase().includes("email not confirmed")) {
            throw new Error(
              "This email is not confirmed yet. In Supabase Dashboard -> Authentication -> Users, click Confirm User (and disable 'Confirm email' under Providers -> Email to skip confirmation for new signups)."
            );
          }
          throw new Error(sbErr?.message ?? "Supabase login failed");
        }
        const token = data.session.access_token;
        setStoredSession(token, data.user?.email ?? email);
        await apiFetch("/auth/sync", { method: "POST", token }).catch(() => {});
        router.push("/dashboard");
      } else {
        const res = await apiFetch<{ access_token: string; email: string }>("/auth/dev-token", {
          method: "POST",
          body: JSON.stringify({ email }),
        });
        setStoredSession(res.access_token, res.email);
        router.push("/dashboard");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-md px-6 py-20">
        <Card>
          <h1 className="text-2xl font-semibold">Log in</h1>
          <p className="mt-1 text-sm text-fg-muted">
            {isSupabaseConfigured
              ? "Sign in with your Supabase account."
              : "Development mode sign-in (configure NEXT_PUBLIC_SUPABASE_URL for Supabase Auth)."}
          </p>
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="block text-sm font-medium">Work or Creator Email</label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="creator@example.com"
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
              />
            </div>
            {isSupabaseConfigured && (
              <div>
                <label htmlFor="password" className="block text-sm font-medium">Password</label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
                />
              </div>
            )}
            {error && <p className="text-sm text-danger">{error}</p>}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Signing in..." : "Continue"}
            </Button>
          </form>
          <p className="mt-4 text-center text-xs text-fg-muted">
            New here?{" "}
            <Link href="/register" className="text-accent hover:underline">Create an account</Link>
          </p>
        </Card>
      </main>
    </div>
  );
}
