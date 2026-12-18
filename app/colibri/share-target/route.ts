import { NextResponse } from "next/server";

/**
 * Fallback handler if an Android Web Share Target POST reaches the server
 * before the Service Worker has finished activating. Redirects gracefully
 * instead of returning HTTP 405.
 */
export async function POST(request: Request) {
  const url = new URL("/colibri?share_error=sw_not_ready", request.url);
  return NextResponse.redirect(url, 303);
}

export async function GET(request: Request) {
  const url = new URL("/colibri", request.url);
  return NextResponse.redirect(url, 302);
}
