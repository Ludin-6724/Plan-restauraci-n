import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { buildWebManifestForHost } from "@/lib/pwa/host-manifest";

export const dynamic = "force-dynamic";

/**
 * Dynamic host-aware Web App Manifest endpoint (`/manifest.webmanifest`).
 * Evaluates `x-forwarded-host` / `host` per request with `Cache-Control: no-store`
 * and `Vary: Host, X-Forwarded-Host` so Vercel's CDN never cross-caches Bosque's
 * manifest into `colibri-bosque.vercel.app`.
 */
export async function GET() {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const manifest = buildWebManifestForHost(host);

  return NextResponse.json(manifest, {
    status: 200,
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "no-store, max-age=0",
      Vary: "Host, X-Forwarded-Host",
    },
  });
}
