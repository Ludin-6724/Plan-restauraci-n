"use client";

import type { Session, User } from "@supabase/supabase-js";
import { tryCreateClient } from "./client";
import { saasSessionCacheKey } from "@/features/finance-saas/utils/session-cache";

export async function getSession(): Promise<Session | null> {
  const sb = tryCreateClient();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session;
}

export async function getUser(): Promise<User | null> {
  const sb = tryCreateClient();
  if (!sb) return null;
  const { data } = await sb.auth.getUser();
  return data.user ?? null;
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

export function onAuthChange(cb: (user: User | null) => void) {
  const sb = tryCreateClient();
  if (!sb) return () => {};
  const { data } = sb.auth.onAuthStateChange((_event, session) => {
    cb(session?.user ?? null);
  });
  return () => data.subscription.unsubscribe();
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
