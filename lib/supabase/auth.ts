"use client";

import type { AuthChangeEvent, Session, User } from "@supabase/supabase-js";
import { tryCreateClient } from "./client";
import { withTimeout } from "@/lib/boot-resilience";
import { saasSessionCacheKey } from "@/features/finance-saas/utils/session-cache";

const DEFAULT_AUTH_TIMEOUT_MS = 6_000;

export async function getSession(
  timeoutMs = DEFAULT_AUTH_TIMEOUT_MS
): Promise<Session | null> {
  const sb = tryCreateClient();
  if (!sb) return null;
  const { value } = await withTimeout(
    sb.auth.getSession().then((res) => res.data.session ?? null),
    timeoutMs,
    null
  );
  return value;
}

export async function getUser(
  timeoutMs = DEFAULT_AUTH_TIMEOUT_MS
): Promise<User | null> {
  const res = await getUserWithStatus(timeoutMs);
  return res.user;
}

export async function getUserWithStatus(
  timeoutMs = DEFAULT_AUTH_TIMEOUT_MS
): Promise<{ user: User | null; timedOut: boolean; networkError: boolean }> {
  const sb = tryCreateClient();
  if (!sb) return { user: null, timedOut: false, networkError: false };

  const fallback = { user: null as User | null, networkError: true };
  const race = await withTimeout(
    sb.auth
      .getUser()
      .then(({ data, error }) => {
        if (error) {
          const status = (error as { status?: number }).status ?? 0;
          const isAuthRevoked =
            status === 401 ||
            status === 403 ||
            error.name === "AuthSessionMissingError";
          return {
            user: null as User | null,
            networkError: !isAuthRevoked,
          };
        }
        return { user: data.user ?? null, networkError: false };
      })
      .catch(() => fallback),
    timeoutMs,
    fallback
  );

  return {
    user: race.value.user,
    timedOut: race.timedOut,
    networkError: race.timedOut || race.value.networkError,
  };
}

function buildCallbackUrl(nextPath?: string): string {
  const base = `${window.location.origin}/auth/callback`;
  if (!nextPath || !nextPath.startsWith("/") || nextPath.startsWith("//")) {
    return base;
  }
  return `${base}?next=${encodeURIComponent(nextPath)}`;
}

export async function signInWithGoogle(nextPath?: string) {
  const sb = tryCreateClient();
  if (!sb) throw new Error("Supabase no configurado");
  const redirectTo = buildCallbackUrl(nextPath);
  return sb.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      queryParams: { access_type: "offline", prompt: "consent" },
    },
  });
}

/** Magic link al correo (signup abierto). */
export async function signInWithEmail(email: string, nextPath?: string) {
  const sb = tryCreateClient();
  if (!sb) throw new Error("Supabase no configurado");
  const clean = email.trim().toLowerCase();
  if (!clean || !clean.includes("@")) {
    return { data: null, error: { message: "Escribe un correo válido." } as Error };
  }
  return sb.auth.signInWithOtp({
    email: clean,
    options: {
      emailRedirectTo: buildCallbackUrl(nextPath),
      shouldCreateUser: true,
    },
  });
}

async function clearSensitiveClientCaches(userId?: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (userId) {
      window.localStorage.removeItem(`bosque-restauracion-v1:u:${userId}`);
      window.localStorage.removeItem(`bosque:colibri-thread:v2:${userId}`);
      window.localStorage.removeItem(`bosque:cloud-sync-meta:v1:${userId}`);
      window.sessionStorage.removeItem(saasSessionCacheKey(userId));
    }
    window.localStorage.removeItem("bosque-restauracion-v1:guest");
    window.localStorage.removeItem("bosque:colibri-thread:v2:anon");
    window.localStorage.removeItem("bosque:colibri-thread:v1");
  } catch {
    /* ignore storage restrictions */
  }
  try {
    if ("caches" in window && typeof window.caches?.delete === "function") {
      await window.caches.delete("colibri-share-v1");
    }
  } catch {
    /* ignore cache API errors */
  }
}

export async function signOut() {
  const sb = tryCreateClient();
  let uid: string | null = null;
  if (sb) {
    try {
      const { data } = await sb.auth.getSession();
      uid = data.session?.user?.id ?? null;
    } catch {
      /* ignore */
    }
  }
  await clearSensitiveClientCaches(uid);
  if (!sb) return;
  await sb.auth.signOut();
}

export function onAuthStateEvent(
  cb: (event: AuthChangeEvent, user: User | null) => void
) {
  const sb = tryCreateClient();
  if (!sb) return () => {};
  const { data } = sb.auth.onAuthStateChange((event, session) => {
    cb(event, session?.user ?? null);
  });
  return () => data.subscription.unsubscribe();
}

export function onAuthChange(cb: (user: User | null) => void) {
  return onAuthStateEvent((_event, user) => cb(user));
}

/** Persists a SaaS customer's UI theme choice across devices via Supabase user_metadata. */
export async function saveColibriThemeMetadata(theme: string): Promise<void> {
  const sb = tryCreateClient();
  if (!sb) return;
  try {
    await sb.auth.updateUser({ data: { colibri_theme: theme } });
  } catch {
    /* localStorage mirror remains authoritative locally */
  }
}
