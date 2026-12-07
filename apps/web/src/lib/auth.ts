"use client";

import { getSupabaseClient } from "@/lib/supabase";

const TOKEN_KEY = "clipforge_access_token";
const USER_KEY = "clipforge_user_email";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export async function getFreshToken(forceRefresh = false): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const sb = getSupabaseClient();
  if (sb) {
    try {
      const result = forceRefresh
        ? await sb.auth.refreshSession()
        : await sb.auth.getSession();
      const session = result.data.session;
      const token = session?.access_token ?? null;
      if (token) {
        const email = session?.user?.email ?? window.localStorage.getItem(USER_KEY) ?? "";
        window.localStorage.setItem(TOKEN_KEY, token);
        if (email) {
          window.localStorage.setItem(USER_KEY, email);
        }
        return token;
      }
      if (forceRefresh) {
        return null;
      }
    } catch {
      if (forceRefresh) {
        return null;
      }
    }
  }
  return getStoredToken();
}

export function setStoredSession(token: string, email: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_KEY, token);
  window.localStorage.setItem(USER_KEY, email);
}

export async function clearStoredSession(): Promise<void> {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
  }
  const sb = getSupabaseClient();
  if (sb) {
    await sb.auth.signOut().catch(() => {});
  }
}
