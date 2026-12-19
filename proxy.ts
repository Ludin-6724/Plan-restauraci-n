import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isColibriHost } from "@/lib/pwa/host-manifest";

/**
 * Host-based root rewrite for the dedicated Colibrí PWA domain (`colibri-bosque.vercel.app`):
 * - ONLY matches `/` so `/auth/confirm`, `/auth/callback`, `/api/*`, `/_next/*`,
 *   `/icons/*`, `/sw.js`, `/colibri/share-target`, and dynamic `/manifest.webmanifest`
 *   are NEVER intercepted or rewritten to HTML.
 * - On `colibri*` hosts, `/` rewrites internally to `/colibri` (preserving query params like `?install=1`).
 * - On Bosque's primary domain (`plan-restauraci-n.vercel.app`), passes through untouched.
 */
export function proxy(request: NextRequest) {
  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");

  if (!isColibriHost(host)) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.pathname = "/colibri";
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/"],
};
