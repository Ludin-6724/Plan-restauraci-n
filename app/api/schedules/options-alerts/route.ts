import { handleSchedule } from "@vercel/schedules";
import { metric } from "@vercel/functions";
import { createAdminClient } from "@/lib/supabase/admin";
import { isWebPushConfigured, sendPushToUser } from "@/lib/push/web-push";
import { isWithinReminderSweepWindow } from "@/features/options-trading/engine/market-schedule";
import type { AlertType } from "@/features/options-trading/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface DueAlertRow {
  id: string;
  user_id: string;
  trade_id: string;
  alert_type: AlertType;
  title: string;
  body: string;
  action_url: string;
  attempts: number;
  metadata: Record<string, unknown> | null;
  trade: {
    status: string;
    partial_taken_at: string | null;
    discard_audited_at: string | null;
  } | null;
}

/**
 * Single recurring Vercel Schedule sweep over Postgres `options_alerts`.
 * Active strictly during NY market hours Mon-Fri 09:30-16:15 America/New_York
 * (with small jitter buffer). Claims due rows atomically with `sent_at IS NULL`
 * to prevent duplicate deliveries across retries or overlapping runs.
 */
export const POST = handleSchedule(async (metadata) => {
  const startedAt = performance.now();
  const now = new Date();

  // Skip stale backfilled runs older than 50 minutes
  if (now.getTime() - metadata.scheduledAt.getTime() > 50 * 60 * 1000) {
    return;
  }

  // Enforce Mon-Fri 09:00-16:45 ET sweep window (individual alert types enforce stricter RTH 09:30-16:25 ET below)
  if (!isWithinReminderSweepWindow(now)) {
    return;
  }

  const admin = createAdminClient();
  const nowIso = now.toISOString();

  const { data: candidates, error } = await admin
    .from("options_alerts")
    .select(
      `
      id,
      user_id,
      trade_id,
      alert_type,
      title,
      body,
      action_url,
      attempts,
      metadata,
      trade:options_trades(status, partial_taken_at, discard_audited_at)
    `
    )
    .eq("status", "PENDING")
    .is("sent_at", null)
    .lte("scheduled_for", nowIso)
    .order("scheduled_for", { ascending: true })
    .limit(50);

  if (error) {
    console.warn("[options-alerts] query due alerts failed:", error.message);
    metric("options.alerts.swept", 1, { outcome: "error" });
    return;
  }

  const rows = (candidates ?? []) as unknown as DueAlertRow[];
  if (rows.length === 0) {
    metric("options.alerts.swept", 0, { outcome: "empty" });
    return;
  }

  const pushEnabled = isWebPushConfigured();
  let sentCount = 0;
  let cancelledCount = 0;

  for (const alert of rows) {
    // Keep RTH alerts strictly inside 09:30-16:25 ET while allowing 09:00-16:45 ET for ticket/custom reminders
    if (!isWithinReminderSweepWindow(now, alert.alert_type)) {
      continue;
    }

    // Idempotent atomic claim: only one worker can transition PENDING (sent_at IS NULL) -> PROCESSING
    const { data: claimed } = await admin
      .from("options_alerts")
      .update({
        status: "PROCESSING",
        execution_id: metadata.executionId,
        attempts: (alert.attempts ?? 0) + 1,
      })
      .eq("id", alert.id)
      .eq("status", "PENDING")
      .is("sent_at", null)
      .select("id")
      .maybeSingle();

    if (!claimed) continue;

    // Validate linked trade still warrants this alert
    const trade = alert.trade;
    const isStaleTicketAlert =
      alert.alert_type === "TICKET_FILL_CHECK" && (!trade || trade.status !== "PLANNED");
    const isStaleCustomAlert =
      alert.alert_type === "CUSTOM_REMINDER" &&
      (!trade || (trade.status !== "PLANNED" && trade.status !== "OPEN"));
    const isStaleDiscardedAlert =
      alert.alert_type === "DISCARDED_EOD_AUDIT" &&
      (!trade || trade.status !== "DISCARDED" || Boolean(trade.discard_audited_at));
    const isStaleOpenAlert =
      (alert.alert_type === "ANTI_THETA_30PCT" ||
        alert.alert_type === "PARTIAL_TAKE_PROFIT" ||
        alert.alert_type === "GAMMA_THETA_RED_ZONE") &&
      (!trade ||
        trade.status !== "OPEN" ||
        (alert.alert_type === "PARTIAL_TAKE_PROFIT" && Boolean(trade.partial_taken_at)));

    if (
      isStaleTicketAlert ||
      isStaleCustomAlert ||
      isStaleOpenAlert ||
      isStaleDiscardedAlert
    ) {
      await admin
        .from("options_alerts")
        .update({ status: "CANCELLED" })
        .eq("id", alert.id);
      cancelledCount += 1;
      continue;
    }

    try {
      let pushMeta: Record<string, unknown> = { pushConfigured: pushEnabled };
      if (pushEnabled) {
        const pushRes = await sendPushToUser(alert.user_id, {
          title: alert.title,
          body: alert.body,
          url: alert.action_url || "/trading",
          tag: `options-alert-${alert.id}`,
          urgency: "high",
          actionLabel: "Abrir trading",
        });
        pushMeta = { ...pushMeta, ...pushRes };
      }

      // Stamp `sent_at` so this alert can never fire twice (also visible in-app even without push subs)
      await admin
        .from("options_alerts")
        .update({
          status: "SENT",
          sent_at: new Date().toISOString(),
          metadata: { ...(alert.metadata ?? {}), delivery: pushMeta },
        })
        .eq("id", alert.id);

      sentCount += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Push delivery error";
      const nextAttempts = (alert.attempts ?? 0) + 1;
      await admin
        .from("options_alerts")
        .update({
          status: nextAttempts >= 3 ? "FAILED" : "PENDING",
          last_error: msg.slice(0, 300),
        })
        .eq("id", alert.id);
    }
  }

  metric("options.alerts.swept", rows.length, { outcome: "processed" });
  metric("options.alerts.sent", sentCount, { outcome: "success" });
  metric("options.alerts.duration_ms", Math.round(performance.now() - startedAt), {
    cancelled: String(cancelledCount),
  });
});
