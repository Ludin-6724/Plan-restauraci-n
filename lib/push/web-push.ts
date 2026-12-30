import "server-only";
import * as webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildBosqueCanonicalUrl,
  isColibriHost,
  isFinanceHost,
} from "@/lib/pwa/host-manifest";
import { resolveFinanceOrigin } from "@/lib/pwa/app-surface";
import { sanitizeRelativePath } from "@/lib/security/origins";
import { isAllowedPushEndpointUrl } from "./validate-endpoint";

export type PushUrgency = "very-low" | "low" | "normal" | "high";

export interface PushNotificationPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  urgency?: PushUrgency;
  ttlSeconds?: number;
  actionLabel?: string;
}

export interface PushDeliveryResult {
  sent: number;
  failed: number;
  removedStale?: number;
  usedColibriFallback?: boolean;
  reason?: string;
}

interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface StoredPushSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  app_host?: string | null;
}

export function getVapidPublicKey(): string {
  return (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim();
}

/**
 * Ensures VAPID subject always conforms to RFC 8292 (`mailto:` or `https://`),
 * which Apple's Web Push gateway (`web.push.apple.com`) strictly validates.
 */
export function normalizeVapidSubject(
  rawSubject?: string | null,
  smtpUser?: string | null
): string {
  const candidate = (rawSubject || "").trim();
  if (candidate) {
    if (/^(?:mailto:|https?:\/\/)/i.test(candidate)) {
      return candidate;
    }
    if (candidate.includes("@") && !candidate.includes(" ")) {
      return `mailto:${candidate}`;
    }
  }
  const smtp = (smtpUser || "").trim();
  if (smtp) {
    return /^mailto:/i.test(smtp) ? smtp : `mailto:${smtp}`;
  }
  return "mailto:soporte@bosque.app";
}

function readVapidConfig(): VapidConfig | null {
  const publicKey = getVapidPublicKey();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = normalizeVapidSubject(
    process.env.VAPID_SUBJECT,
    process.env.SMTP_USER
  );

  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject };
}

export function isWebPushConfigured(): boolean {
  return readVapidConfig() !== null;
}

function extractPushProviderHost(endpoint: string): string {
  try {
    return new URL(endpoint).hostname.toLowerCase();
  } catch {
    return "invalid";
  }
}

function buildCanonicalUrlForSubscription(
  rawUrl: string,
  appHost?: string | null
): string {
  if (isFinanceHost(appHost)) {
    const trimmed = (rawUrl || "/finanzas").trim();
    const safePath = sanitizeRelativePath(
      trimmed.startsWith("/") ? trimmed : `/${trimmed}`
    );
    return new URL(safePath, resolveFinanceOrigin()).toString();
  }
  return buildBosqueCanonicalUrl(rawUrl);
}

/**
 * Partitions push subscriptions so Bosque / Finanzas endpoints are always
 * targeted first and Colibrí-chat-origin subscriptions act strictly as fallback
 * when no primary subscription exists or succeeds.
 */
export function partitionSubscriptionsByHost<
  T extends { app_host?: string | null },
>(subs: T[]): { primary: T[]; colibriFallback: T[] } {
  const primary: T[] = [];
  const colibriFallback: T[] = [];
  for (const sub of subs) {
    if (isColibriHost(sub.app_host)) {
      colibriFallback.push(sub);
    } else {
      primary.push(sub);
    }
  }
  return { primary, colibriFallback };
}

async function deliverBatch(
  subs: StoredPushSubscription[],
  payload: PushNotificationPayload,
  options: { TTL: number; urgency: PushUrgency }
): Promise<{
  sent: number;
  failed: number;
  staleIds: string[];
  errorStatuses: number[];
}> {
  let sent = 0;
  let failed = 0;
  const staleIds: string[] = [];
  const errorStatuses: number[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      if (!isAllowedPushEndpointUrl(sub.endpoint)) {
        failed += 1;
        staleIds.push(sub.id);
        return;
      }

      const canonicalUrl = buildCanonicalUrlForSubscription(
        payload.url,
        sub.app_host
      );
      const bodyJson = JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: payload.url,
        canonicalUrl,
        tag: payload.tag ?? "bosque-routine",
        actionLabel: payload.actionLabel ?? "Abrir",
      });

      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          bodyJson,
          options
        );
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        const rawBody =
          typeof err === "object" && err !== null && "body" in err
            ? String((err as { body?: unknown }).body ?? "")
            : "";
        errorStatuses.push(statusCode);
        if (statusCode === 404 || statusCode === 410 || statusCode === 403) {
          staleIds.push(sub.id);
        }
        // Always log structured, PII-safe diagnostics (including Apple APNs 403/400/410 reasons)
        console.warn(
          "[web-push] delivery error:",
          JSON.stringify({
            statusCode: statusCode || "unknown",
            provider: extractPushProviderHost(sub.endpoint),
            host: sub.app_host || "legacy",
            pruned: statusCode === 404 || statusCode === 410 || statusCode === 403,
            body: rawBody ? rawBody.slice(0, 160) : undefined,
            message: err instanceof Error ? err.message.slice(0, 140) : "error",
          })
        );
      }
    })
  );

  return { sent, failed, staleIds, errorStatuses };
}

/**
 * Sends a high-urgency Web Push notification to the user's primary subscriptions
 * (Bosque / Colibrí Finanzas, falling back to Colibrí-chat subscriptions only if
 * none succeed). Automatically cleans up expired/revoked endpoints (403/404/410).
 */
export async function sendPushToUser(
  targetUserId: string,
  payload: PushNotificationPayload
): Promise<PushDeliveryResult> {
  const cfg = readVapidConfig();
  if (!cfg) {
    return { sent: 0, failed: 0, reason: "vapid_not_configured" };
  }

  webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);

  const admin = createAdminClient();
  const { data: subs, error } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, app_host")
    .eq("user_id", targetUserId);

  if (error || !subs || subs.length === 0) {
    return { sent: 0, failed: 0, reason: "no_subscriptions" };
  }

  const urgency: PushUrgency = payload.urgency ?? "high";
  const ttlSeconds = payload.ttlSeconds ?? 60 * 60 * 12;

  const typedSubs = subs as StoredPushSubscription[];
  const { primary, colibriFallback } = partitionSubscriptionsByHost(typedSubs);
  const sendOptions = { TTL: ttlSeconds, urgency };

  let sent = 0;
  let failed = 0;
  const staleIds: string[] = [];
  const errorStatuses: number[] = [];
  let usedColibriFallback = false;

  if (primary.length > 0) {
    const primaryRes = await deliverBatch(primary, payload, sendOptions);
    sent += primaryRes.sent;
    failed += primaryRes.failed;
    staleIds.push(...primaryRes.staleIds);
    errorStatuses.push(...primaryRes.errorStatuses);
  }

  // Only fall back to Colibrí-origin subscriptions if no primary subscription succeeded
  if (sent === 0 && colibriFallback.length > 0) {
    usedColibriFallback = true;
    const fallbackRes = await deliverBatch(colibriFallback, payload, sendOptions);
    sent += fallbackRes.sent;
    failed += fallbackRes.failed;
    staleIds.push(...fallbackRes.staleIds);
    errorStatuses.push(...fallbackRes.errorStatuses);
  }

  if (staleIds.length > 0) {
    await admin.from("push_subscriptions").delete().in("id", staleIds);
  }

  console.info(
    "[web-push] dispatch:",
    JSON.stringify({
      tag: payload.tag ?? "bosque-routine",
      urgency,
      primaryCount: primary.length,
      colibriCount: colibriFallback.length,
      usedColibriFallback,
      sent,
      failed,
      removedStale: staleIds.length,
      errorStatuses: errorStatuses.length > 0 ? errorStatuses : undefined,
    })
  );

  return {
    sent,
    failed,
    removedStale: staleIds.length,
    usedColibriFallback,
  };
}
