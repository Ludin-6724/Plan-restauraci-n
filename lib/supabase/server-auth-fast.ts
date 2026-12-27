import { cookies } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { createClient } from "./server";
import { isSupabaseConfigured } from "./config";

const SB_AUTH_COOKIE_RE = /^sb-[a-z0-9_-]+-auth-token(?:\.\d+)?$/i;

/**
 * Pure check for whether the request carries a non-empty Supabase SSR auth cookie.
 * Allows public guest landing requests to short-circuit in <0.1ms with zero network I/O.
 */
export function hasSupabaseAuthCookie(
  cookieList: ReadonlyArray<{ name: string; value?: string }>
): boolean {
  return cookieList.some(
    (c) => SB_AUTH_COOKIE_RE.test(c.name) && Boolean(c.value && c.value.trim())
  );
}

/**
 * Server-only user lookup optimized for public/private SSR branching.
 * Returns `null` immediately when no Supabase auth cookie is present; otherwise
 * validates the session against Supabase Auth via `@supabase/ssr`.
 */
export async function getServerAuthenticatedUser(): Promise<User | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const cookieStore = await cookies();
    if (!hasSupabaseAuthCookie(cookieStore.getAll())) {
      return null;
    }
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error) return null;
    return data.user ?? null;
  } catch {
    return null;
  }
}
