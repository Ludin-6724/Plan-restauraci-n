import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/config";
import {
  resolveSafeRequestOrigin,
  sanitizeRelativePath,
} from "@/lib/security/origins";

function safeRedirect(url: string): NextResponse {
  const res = NextResponse.redirect(url);
  res.headers.set("Cache-Control", "no-store, max-age=0");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const origin = resolveSafeRequestOrigin(request);
  const code = searchParams.get("code");
  const next = sanitizeRelativePath(searchParams.get("next"));

  if (!isSupabaseConfigured()) {
    return safeRedirect(`${origin}/?error=config`);
  }

  if (code) {
    const cookieStore = await cookies();
    const { url, anonKey } = getSupabaseEnv();
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            /* ignore */
          }
        },
      },
    });

    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      return safeRedirect(`${origin}${next}`);
    }
  }

  return safeRedirect(`${origin}/?error=auth`);
}
