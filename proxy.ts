import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Optional subdomain routing (`colibri.<custom-domain>` or `colibri-*.vercel.app`):
 * - Rewrites `/` -> `/colibri` and `/manifest.webmanifest` -> `/colibri/root-manifest.webmanifest`.
 * - On the primary Bosque domain, passes through untouched so the entire origin uses
 *   ONE unified `/manifest.webmanifest` + `/sw.js` with pinnable Android `shortcuts`.
 */
export function proxy(request: NextRequest) {
  const host = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  ).toLowerCase();
  if (!host.startsWith("colibri")) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();

  if (url.pathname === "/") {
    url.pathname = "/colibri";
    return NextResponse.rewrite(url);
  }

  if (url.pathname === "/manifest.webmanifest") {
    url.pathname = "/colibri/root-manifest.webmanifest";
    return NextResponse.rewrite(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/manifest.webmanifest"],
};
