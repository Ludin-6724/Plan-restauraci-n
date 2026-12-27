import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { buildWebManifestForHost } from "@/lib/pwa/host-manifest";

export const dynamic = "force-dynamic";

/**
 * Dynamic host-aware Web App Manifest endpoint (`/manifest.webmanifest`).
 * Evaluates `x-forwarded-host` / `host` per hostname and caches cleanly at
 * Vercel's CDN edge keyed by `Host` (preventing cross-host pollution while
 * eliminating redundant serverless invocations on every page load).
 */
export async function GET() {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const manifest = buildWebManifestForHost(host);

  return NextResponse.json(manifest, {
    status: 200,
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      Vary: "Host",
    },
  });
}
