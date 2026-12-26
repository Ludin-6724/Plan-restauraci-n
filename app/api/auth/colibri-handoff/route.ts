import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  isAllowedAppOrigin,
  isTrustedSameSiteNavigationOrPost,
} from "@/lib/security/origins";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_COLIBRI_ORIGIN = "https://colibri-bosque.vercel.app";

function resolveColibriOrigin(): string {
  const raw = (process.env.NEXT_PUBLIC_COLIBRI_URL || "").trim();
  if (!raw) return DEFAULT_COLIBRI_ORIGIN;
  try {
    const parsed = new URL(raw);
    if (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      isAllowedAppOrigin(parsed.origin)
    ) {
      return parsed.origin;
    }
  } catch {
    // Fall back to default Colibrí origin on invalid env value
  }
  return DEFAULT_COLIBRI_ORIGIN;
}

function noStoreRedirect(url: string, status: 303 | 307 = 303): NextResponse {
  const res = NextResponse.redirect(url, status);
  res.headers.set("Cache-Control", "no-store, max-age=0");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}

/**
 * Generates an independent one-time Supabase magiclink `hashed_token` for the currently
 * authenticated Bosque user (without sending an email) and redirects to Colibrí's
 * `/auth/confirm` endpoint so Colibrí mints its own isolated refresh-token session family.
 * Enforces same-site Origin / Sec-Fetch-Site checks to block cross-site handoff CSRF.
 */
async function performColibriHandoff(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();
  const colibriOrigin = resolveColibriOrigin();

  if (!isTrustedSameSiteNavigationOrPost(request)) {
    metric("auth.colibri_handoff.completed", 1, { outcome: "csrf_blocked" });
    return NextResponse.json(
      { error: "Solicitud cross-site rechazada." },
      {
        status: 403,
        headers: {
          "Cache-Control": "no-store, max-age=0",
          "Referrer-Policy": "no-referrer",
        },
      }
    );
  }

  if (!isSupabaseConfigured()) {
    metric("auth.colibri_handoff.completed", 1, { outcome: "unconfigured" });
    return noStoreRedirect(`${colibriOrigin}/?install=1`);
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user?.email) {
      metric("auth.colibri_handoff.completed", 1, { outcome: "unauthenticated" });
      return noStoreRedirect(`${colibriOrigin}/?install=1`);
    }

    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: user.email,
    });

    const hashedToken = data?.properties?.hashed_token;
    if (error || !hashedToken) {
      metric("auth.colibri_handoff.completed", 1, { outcome: "generate_failed" });
      return noStoreRedirect(`${colibriOrigin}/?install=1&auth_error=handoff_failed`);
    }

    const confirmUrl = new URL("/auth/confirm", colibriOrigin);
    confirmUrl.searchParams.set("token_hash", hashedToken);
    confirmUrl.searchParams.set("type", "magiclink");
    confirmUrl.searchParams.set("install", "1");

    metric("auth.colibri_handoff.completed", 1, { outcome: "success" });
    metric("auth.colibri_handoff.duration_ms", Date.now() - startedAt, {
      outcome: "success",
    });

    return noStoreRedirect(confirmUrl.toString(), 303);
  } catch {
    metric("auth.colibri_handoff.completed", 1, { outcome: "error" });
    metric("auth.colibri_handoff.duration_ms", Date.now() - startedAt, {
      outcome: "error",
    });
    return noStoreRedirect(`${colibriOrigin}/?install=1&auth_error=handoff_failed`);
  }
}

export async function POST(request: Request) {
  return performColibriHandoff(request);
}

/**
 * Compatibility handler for already-open tabs while migrating to POST form handoff.
 * Rejects cross-site navigations via Sec-Fetch-Site checks.
 */
export async function GET(request: Request) {
  return performColibriHandoff(request);
}
