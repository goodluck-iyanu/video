"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { MarketingHeader } from "@/components/marketing-shell";
import { Card } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import { setStoredSession } from "@/lib/auth";
import { getSupabaseClient } from "@/lib/supabase";

function CallbackHandler() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const run = async () => {
      const errDesc = searchParams.get("error_description") || searchParams.get("error");
      if (errDesc) {
        setError(errDesc);
        return;
      }

      const supabase = getSupabaseClient();
      if (!supabase) {
        setError("Supabase client is not configured.");
        return;
      }

      const code = searchParams.get("code");
      if (code) {
        const { error: exchErr } = await supabase.auth.exchangeCodeForSession(code);
        if (exchErr) {
          setError(exchErr.message);
          return;
        }
      }

      const { data, error: sessErr } = await supabase.auth.getSession();
      if (sessErr || !data.session) {
        setError(sessErr?.message ?? "Email confirmed. Please log in to continue.");
        return;
      }

      const token = data.session.access_token;
      const email = data.session.user?.email ?? "";
      setStoredSession(token, email);
      await apiFetch("/auth/sync", { method: "POST", token }).catch(() => {});
      router.replace("/dashboard");
    };

    run().catch((err) => {
      setError(err instanceof Error ? err.message : "Confirmation failed.");
    });
  }, [router, searchParams]);

  return (
    <Card>
      <h1 className="text-xl font-semibold">Completing Sign In</h1>
      {error ? (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-danger">{error}</p>
          <Link href="/login" className="inline-block text-sm text-accent hover:underline">
            Go to Login
          </Link>
        </div>
      ) : (
        <p className="mt-2 text-sm text-fg-muted">
          Verifying your Supabase confirmation and opening your workspace...
        </p>
      )}
    </Card>
  );
}

export default function AuthCallbackPage() {
  return (
    <div className="min-h-screen bg-bg text-fg">
      <MarketingHeader />
      <main className="mx-auto max-w-md px-6 py-20">
        <Suspense
          fallback={
            <Card>
              <p className="text-sm text-fg-muted">Verifying confirmation...</p>
            </Card>
          }
        >
          <CallbackHandler />
        </Suspense>
      </main>
    </div>
  );
}
