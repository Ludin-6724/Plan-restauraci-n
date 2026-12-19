import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { metric } from "@vercel/functions";
import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "magiclink",
  "email",
  "signup",
  "invite",
  "recovery",
  "email_change",
]);

function parseOtpType(raw: string | null): EmailOtpType {
  if (raw && ALLOWED_OTP_TYPES.has(raw as EmailOtpType)) {
    return raw as EmailOtpType;
  }
  return "magiclink";
}

function resolveRequestOrigin(request: NextRequest): string {
  const forwardedHost = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .split(",")[0]!
    .trim();
  const forwardedProto = (
    request.headers.get("x-forwarded-proto") ||
    request.nextUrl.protocol.replace(":", "") ||
    "https"
  )
    .split(",")[0]!
    .trim();
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  return request.nextUrl.origin;
}

/**
 * Verifies a one-time `token_hash` via `@supabase/ssr` `verifyOtp`, persisting the
 * brand-new independent session cookies directly on the redirect response for Colibrí.
 *
 * Idempotent: if the token was already consumed but the caller already holds a valid
 * session on this domain, redirects cleanly to Colibrí without surfacing an error.
 */
export async function GET(request: NextRequest) {
  const startedAt = Date.now();
  const { searchParams } = new URL(request.url);
  const tokenHash = (searchParams.get("token_hash") || "").trim();
  const otpType = parseOtpType(searchParams.get("type"));
  const wantsInstall = searchParams.get("install") === "1";

  const origin = resolveRequestOrigin(request);
  const cleanDest = new URL(wantsInstall ? "/?install=1" : "/", origin);

  const buildRedirect = (targetUrl: URL): NextResponse => {
    const res = NextResponse.redirect(targetUrl, 307);
    res.headers.set("Cache-Control", "no-store, max-age=0");
    return res;
  };

  if (!isSupabaseConfigured()) {
    metric("auth.colibri_confirm.completed", 1, { outcome: "unconfigured" });
    return buildRedirect(cleanDest);
  }

  const response = buildRedirect(cleanDest);
  const { url, anonKey } = getSupabaseEnv();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  if (tokenHash) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    });

    if (!error) {
      metric("auth.colibri_confirm.completed", 1, { outcome: "success" });
      metric("auth.colibri_confirm.duration_ms", Date.now() - startedAt, {
        outcome: "success",
      });
      return response;
    }
  }

  // Token missing or already consumed: if this domain already has a valid session, proceed cleanly
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    metric("auth.colibri_confirm.completed", 1, { outcome: "already_signed_in" });
    metric("auth.colibri_confirm.duration_ms", Date.now() - startedAt, {
      outcome: "already_signed_in",
    });
    return response;
  }

  metric("auth.colibri_confirm.completed", 1, { outcome: "expired" });
  metric("auth.colibri_confirm.duration_ms", Date.now() - startedAt, {
    outcome: "expired",
  });

  const expiredDest = new URL(cleanDest.toString());
  expiredDest.searchParams.set("auth_error", "expired");
  return buildRedirect(expiredDest);
}
