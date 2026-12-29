import { cache } from "react";
import { cookies } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { withTimeout } from "@/lib/boot-resilience";
import { hasSupabaseAuthCookie } from "./auth-cookie";
import { createClient } from "./server";
import { isSupabaseConfigured } from "./config";

export { hasSupabaseAuthCookie };

const SERVER_AUTH_TIMEOUT_MS = 4_000;

/**
 * Request-memoized server-only user lookup optimized for public/private SSR branching.
 * - Deduplicates multiple calls within a single render pass (`RootLayout`, `AppLayout`, `FinanzasPage`).
 * - Returns `null` immediately when no Supabase auth cookie is present.
 * - Bounded by a 4s timeout so a stalled upstream auth call never blocks SSR.
 */
export const getServerAuthenticatedUser = cache(
  async (): Promise<User | null> => {
    if (!isSupabaseConfigured()) return null;
    try {
      const cookieStore = await cookies();
      if (!hasSupabaseAuthCookie(cookieStore.getAll())) {
        return null;
      }
      const supabase = await createClient();
      const { value } = await withTimeout(
        supabase.auth.getUser().then(({ data, error }) => (error ? null : data.user ?? null)),
        SERVER_AUTH_TIMEOUT_MS,
        null
      );
      return value;
    } catch {
      return null;
    }
  }
);
