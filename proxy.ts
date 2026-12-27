import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { resolveHostRouting } from "@/lib/pwa/app-surface";

/**
 * Host-based separation of the three apps served by this deployment:
 * - Colibrí chat (`colibri*`): `/` rewrites to `/colibri`; every other app page redirects to `/`.
 * - Colibrí Finanzas (`finanzas*` / `NEXT_PUBLIC_FINANCE_HOSTS`): `/` rewrites to `/finanzas`,
 *   and Bosque personal routes redirect to `/finanzas`.
 * - Bosque (`plan-restauraci-n`): untouched.
 *
 * NEVER intercepts `/auth/*`, `/api/*`, `/_next/*`, `/icons/*`, `/sw.js`,
 * `/colibri/share-target`, or `/manifest.webmanifest` (not in the matcher).
 * Authorization is ALSO enforced server-side via `BOSQUE_OWNER_EMAIL` regardless of host.
 */
export function proxy(request: NextRequest) {
  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  const decision = resolveHostRouting(host, request.nextUrl.pathname);

  if (decision.type === "rewrite") {
    const url = request.nextUrl.clone();
    url.pathname = decision.pathname;
    return NextResponse.rewrite(url);
  }

  if (decision.type === "redirect") {
    const url = request.nextUrl.clone();
    url.pathname = decision.pathname;
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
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
