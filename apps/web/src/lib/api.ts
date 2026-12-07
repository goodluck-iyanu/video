import { clearStoredSession, getFreshToken } from "@/lib/auth";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api/v1";

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;

  const doFetch = async (bearer?: string): Promise<Response> => {
    try {
      return await fetch(`${API_URL}${path}`, {
        ...rest,
        headers: {
          "Content-Type": "application/json",
          ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
          ...(headers ?? {}),
        },
        cache: "no-store",
      });
    } catch {
      throw new Error(`Cannot reach API at ${API_URL}. Please check your server or environment configuration.`);
    }
  };

  let res = await doFetch(token);
  if (res.status === 401 && token && typeof window !== "undefined") {
    const refreshed = await getFreshToken(true);
    if (refreshed && refreshed !== token) {
      res = await doFetch(refreshed);
    }
    if (res.status === 401) {
      await clearStoredSession();
      window.location.replace("/login");
      throw new Error("Session expired. Redirecting to sign in...");
    }
  }

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text}`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export function formatNairaMinor(minor: number, currency = "NGN"): string {
  const major = minor / 100;
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(major);
}
