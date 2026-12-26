import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isColibriHost, isFinanceHost } from "@/lib/pwa/host-manifest";

const BOSQUE_PRIVATE_PATHS = [
  "/rutina",
  "/diario",
  "/palabra",
  "/panico",
  "/santidad",
  "/trading",
  "/software",
  "/lecturas",
  "/verdades",
  "/ejercicio",
  "/tablero",
  "/progreso",
  "/archivo",
  "/calendario",
  "/acompanar",
];

/**
 * Host-based routing for dedicated PWA domains:
 * - On `colibri*` hosts: `/` rewrites internally to `/colibri` (preserving query params).
 * - On `finanzas*` / `NEXT_PUBLIC_FINANCE_HOSTS`: `/` rewrites internally to `/finanzas`,
 *   and Bosque personal routes redirect cleanly to `/finanzas`.
 * - NEVER intercepts `/auth/*`, `/api/*`, `/_next/*`, `/icons/*`, `/sw.js`,
 *   `/colibri/share-target`, or `/manifest.webmanifest`.
 * - Note: true authorization for Bosque vs. Colibrí Finanzas is ALSO enforced server-side
 *   via `BOSQUE_OWNER_EMAIL` regardless of host.
 */
export function proxy(request: NextRequest) {
  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  const pathname = request.nextUrl.pathname;

  if (isFinanceHost(host)) {
    if (pathname === "/") {
      const url = request.nextUrl.clone();
      url.pathname = "/finanzas";
      return NextResponse.rewrite(url);
    }
    if (
      BOSQUE_PRIVATE_PATHS.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
      )
    ) {
      const url = request.nextUrl.clone();
      url.pathname = "/finanzas";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  if (isColibriHost(host) && pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/colibri";
    return NextResponse.rewrite(url);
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
  ],
};
