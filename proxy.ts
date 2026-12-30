import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { withTimeout } from "@/lib/boot-resilience";
import { resolveHostRouting } from "@/lib/pwa/app-surface";
import { hasSupabaseAuthCookie } from "@/lib/supabase/auth-cookie";
import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/config";

const PROXY_SESSION_REFRESH_TIMEOUT_MS = 2_500;

/**
 * Host-based separation of the three apps served by this deployment + guarded Supabase
 * SSR session cookie refresh:
 * - Colibrí chat (`colibri*`): `/` rewrites to `/colibri`; every other app page redirects to `/`.
 * - Colibrí Finanzas (`finanzas*` / `NEXT_PUBLIC_FINANCE_HOSTS`): `/` rewrites to `/finanzas`,
 *   and Bosque personal routes redirect to `/finanzas`.
 * - Bosque (`plan-restauraci-n`): untouched.
 * - Authenticated requests (non-empty `sb-*-auth-token` cookie): refreshes expiring JWT cookies
 *   via `supabase.auth.getClaims()` with a strict 2.5s fail-open timeout so hard reloads never
 *   send stale cookies to Server Components or `/api/saas/session`. Unauthenticated visitors pay 0ms.
 *
 * NEVER intercepts `/auth/*`, `/api/*`, `/_next/*`, `/icons/*`, `/sw.js`,
 * `/colibri/share-target`, or `/manifest.webmanifest` (not in the matcher).
 * Authorization is ALSO enforced server-side via `BOSQUE_OWNER_EMAIL` regardless of host.
 */
export async function proxy(request: NextRequest) {
  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  const pathname = request.nextUrl.pathname;
  const decision = resolveHostRouting(host, pathname);

  if (decision.type === "redirect") {
    const url = request.nextUrl.clone();
    url.pathname = decision.pathname;
    if (decision.preserveSearchWithTab) {
      url.searchParams.set("tab", decision.preserveSearchWithTab);
    } else {
      url.search = "";
    }
    return NextResponse.redirect(url);
  }

  const requestHeaders = new Headers(request.headers);
  // Strip any spoofed header before setting our internal route signal.
  requestHeaders.delete("x-finanzas-public-route");

  const rewriteUrl =
    decision.type === "rewrite" ? request.nextUrl.clone() : null;
  if (rewriteUrl && decision.type === "rewrite") {
    rewriteUrl.pathname = decision.pathname;
    if (decision.pathname === "/finanzas") {
      requestHeaders.set("x-finanzas-public-route", "1");
    }
  } else if (pathname === "/finanzas") {
    requestHeaders.set("x-finanzas-public-route", "1");
  }

  const buildResponse = () =>
    rewriteUrl
      ? NextResponse.rewrite(rewriteUrl, {
          request: { headers: requestHeaders },
        })
      : NextResponse.next({
          request: { headers: requestHeaders },
        });

  let response = buildResponse();

  // Fast-path skip for guests (0 network I/O) and unconfigured environments
  if (
    isSupabaseConfigured() &&
    hasSupabaseAuthCookie(request.cookies.getAll())
  ) {
    try {
      const { url, anonKey } = getSupabaseEnv();
      const supabase = createServerClient(url, anonKey, {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet, headers) {
            cookiesToSet.forEach(({ name, value }) => {
              request.cookies.set(name, value);
            });
            const serializedCookies = request.cookies
              .getAll()
              .map((c) => `${c.name}=${c.value}`)
              .join("; ");
            if (serializedCookies) {
              requestHeaders.set("cookie", serializedCookies);
            } else {
              requestHeaders.delete("cookie");
            }
            response = buildResponse();
            cookiesToSet.forEach(({ name, value, options }) => {
              response.cookies.set(name, value, options);
            });
            if (headers) {
              Object.entries(headers).forEach(([key, value]) => {
                response.headers.set(key, value);
              });
            }
          },
        },
      });

      await withTimeout(
        supabase.auth.getClaims().then(() => true),
        PROXY_SESSION_REFRESH_TIMEOUT_MS,
        false
      );
    } catch {
      // Fail-open: never block navigation if Supabase Auth is temporarily unreachable
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/",
    "/rutina/:path*",
    "/diario/:path*",
    "/palabra/:path*",
    "/panico/:path*",
    "/santidad/:path*",
    "/trading/:path*",
    "/software/:path*",
    "/lecturas/:path*",
    "/verdades/:path*",
    "/ejercicio/:path*",
    "/tablero/:path*",
    "/progreso/:path*",
    "/archivo/:path*",
    "/calendario/:path*",
    "/acompanar/:path*",
    "/finanzas/:path*",
    "/suscriptores/:path*",
    "/ajustes/:path*",
    "/pago/:path*",
  ],
};
