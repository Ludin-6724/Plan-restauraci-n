import * as webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

export interface PushNotificationPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function getVapidPublicKey(): string {
  return (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim();
}

function readVapidConfig(): VapidConfig | null {
  const publicKey = getVapidPublicKey();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject =
    (process.env.VAPID_SUBJECT || "").trim() ||
    (process.env.SMTP_USER ? `mailto:${process.env.SMTP_USER.trim()}` : "mailto:soporte@bosque.app");

  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject };
}

export function isWebPushConfigured(): boolean {
  return readVapidConfig() !== null;
}

/**
 * Sends a Web Push notification to all active subscribed devices of `targetUserId`.
 * Automatically cleans up expired/revoked endpoints (HTTP 404 / 410).
 */
export async function sendPushToUser(
  targetUserId: string,
  payload: PushNotificationPayload
): Promise<{ sent: number; failed: number; reason?: string }> {
  const cfg = readVapidConfig();
  if (!cfg) {
    return { sent: 0, failed: 0, reason: "vapid_not_configured" };
  }

  webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);

  const admin = createAdminClient();
  const { data: subs, error } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", targetUserId);

  if (error || !subs || subs.length === 0) {
    return { sent: 0, failed: 0, reason: "no_subscriptions" };
  }

  const bodyJson = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url,
    tag: payload.tag ?? "bosque-routine",
  });

  let sent = 0;
  let failed = 0;
  const staleIds: string[] = [];

  await Promise.all(
    subs.map(async (sub) => {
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
          { TTL: 60 * 60 * 12 }
        );
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(sub.id);
        } else {
          console.warn("[web-push] delivery error:", statusCode || err);
        }
      }
    })
  );

  if (staleIds.length > 0) {
    await admin.from("push_subscriptions").delete().in("id", staleIds);
  }

  return { sent, failed };
}
