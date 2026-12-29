const SB_AUTH_COOKIE_RE = /^sb-[a-z0-9_-]+-auth-token(?:\.\d+)?$/i;

/**
 * Pure check for whether a cookie list carries a non-empty Supabase SSR auth cookie.
 * Allows public guest requests in `proxy.ts` and SSR layouts to short-circuit in <0.1ms
 * with zero network I/O.
 */
export function hasSupabaseAuthCookie(
  cookieList: ReadonlyArray<{ name: string; value?: string }>
): boolean {
  return cookieList.some(
    (c) => SB_AUTH_COOKIE_RE.test(c.name) && Boolean(c.value && c.value.trim())
  );
}
