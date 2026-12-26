import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isColibriHost } from "@/lib/pwa/host-manifest";
import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/config";

/**
 * Request proxy (Next.js 16):
 * 1) Preserves host-based root rewrite for the dedicated Colibrí PWA domain
 *    (`colibri-bosque.vercel.app`: `/` -> internal `/colibri`, keeping query params).
 * 2) Passively refreshes Supabase SSR auth cookies on HTML page navigations so
 *    server route handlers receive fresh tokens without breaking unauthenticated
 *    public/landing flows (`/`, `/acompanar/[token]`).
 *
 * Explicitly excludes `/api/*`, `/auth/*`, `/_next/*`, `/icons/*`, `/forest/*`,
 * `/bible/*`, `/sw.js`, `/manifest.webmanifest`, and `/colibri/share-target`.
 */
export async function proxy(request: NextRequest) {
  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  const isRootColibriRewrite =
    request.nextUrl.pathname === "/" && isColibriHost(host);

  const buildBaseResponse = () => {
    if (isRootColibriRewrite) {
      const url = request.nextUrl.clone();
      url.pathname = "/colibri";
      return NextResponse.rewrite(url);
    }
    return NextResponse.next({ request });
  };

  let response = buildBaseResponse();

  // Refresh Supabase SSR session cookies only when a Supabase auth cookie is present
  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-"));

  if (hasAuthCookie && isSupabaseConfigured()) {
    try {
      const { url, anonKey } = getSupabaseEnv();
      const supabase = createServerClient(url, anonKey, {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value)
            );
            response = buildBaseResponse();
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            );
          },
        },
      });
      await supabase.auth.getUser();
    } catch {
      // Never block page rendering if auth refresh fails transiently
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|auth|icons|forest|bible|favicon\\.ico|sw\\.js|manifest\\.webmanifest|colibri/share-target|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4|json|css|js|map|txt|xml)$).*)",
  ],
};
