import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Enables a dedicated Colibrí hostname (e.g. `colibri-*.vercel.app` or `colibri.<domain>`)
 * to mount `/colibri` at root `/` with an origin-root manifest (`scope: "/"`) and service worker,
 * guaranteeing a 100% separate Android WebAPK with zero same-origin collision against Bosque.
 *
 * On the main Bosque hostname, all requests pass through untouched.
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

  if (
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/colibri/manifest.webmanifest"
  ) {
    url.pathname = "/colibri/root-manifest.webmanifest";
    return NextResponse.rewrite(url);
  }

  if (url.pathname === "/sw.js") {
    url.pathname = "/colibri/sw.js";
    return NextResponse.rewrite(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/manifest.webmanifest", "/colibri/manifest.webmanifest", "/sw.js"],
};
