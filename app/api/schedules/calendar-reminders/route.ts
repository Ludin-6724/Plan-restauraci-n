import { handleSchedule } from "@vercel/schedules";
import { metric } from "@vercel/functions";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveOwnerUserId } from "@/lib/auth/owner";
import { isWebPushConfigured, sendPushToUser } from "@/lib/push/web-push";
import {
  CALENDAR_CATEGORY_META,
  type CalendarCategory,
} from "@/features/calendar/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface DueCalendarReminderRow {
  id: string;
  user_id: string;
  title: string;
  starts_at: string;
  all_day: boolean;
  category: CalendarCategory;
  location: string;
  reminder_minutes_before: number | null;
}

function formatInTimezone(
  iso: string,
  timeZone: string
): { localDate: string; localTime: string } {
  let tz = timeZone;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    tz = "America/Mexico_City";
  }

  const dt = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(dt);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const hh = String(Number(get("hour")) % 24).padStart(2, "0");
  return {
    localDate: `${get("year")}-${get("month")}-${get("day")}`,
    localTime: `${hh}:${get("minute")}`,
  };
}

/**
 * Private Vercel Schedule sweep over `public.calendar_events` (every 15 min, 24/7).
 * Uses a 5-minute lookahead window to absorb Hobby jitter and atomically claims
 * each row (`reminder_status = 'PENDING' AND reminded_at IS NULL`) so a push
 * notification is never delivered twice across retries or overlapping runs.
 */
export const POST = handleSchedule(async (metadata) => {
  const startedAt = performance.now();
  const now = new Date();

  // Skip stale backfilled runs older than 50 minutes
  if (now.getTime() - metadata.scheduledAt.getTime() > 50 * 60 * 1000) {
    return;
  }

  if (!isWebPushConfigured()) {
    metric("calendar.reminders.swept", 0, { outcome: "push_unconfigured" });
    return;
  }

  const admin = createAdminClient();
  const lookaheadIso = new Date(now.getTime() + 5 * 60_000).toISOString();
  const staleFloorIso = new Date(now.getTime() - 30 * 60_000).toISOString();

  // First mark expired un-sent reminders (event started >30m ago) as SKIPPED so index stays tiny
  await admin
    .from("calendar_events")
    .update({ reminder_status: "SKIPPED" })
    .eq("status", "CONFIRMED")
    .eq("reminder_status", "PENDING")
    .is("reminded_at", null)
    .lt("starts_at", staleFloorIso);

  const { data: candidates, error } = await admin
    .from("calendar_events")
    .select(
      "id, user_id, title, starts_at, all_day, category, location, reminder_minutes_before"
    )
    .eq("status", "CONFIRMED")
    .eq("reminder_status", "PENDING")
    .is("reminded_at", null)
    .lte("remind_at", lookaheadIso)
    .gte("starts_at", staleFloorIso)
    .order("remind_at", { ascending: true })
    .limit(50);

  if (error) {
    console.warn("[calendar-reminders] query due reminders failed:", error.message);
    metric("calendar.reminders.swept", 1, { outcome: "error" });
    return;
  }

  const rows = (candidates ?? []) as DueCalendarReminderRow[];
  if (rows.length === 0) {
    metric("calendar.reminders.swept", 0, { outcome: "empty" });
    return;
  }

  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const { data: prefsRows } = await admin
    .from("push_preferences")
    .select("user_id, timezone")
    .in("user_id", userIds);

  const ownerUserId = await resolveOwnerUserId();
  const tzByUser = new Map<string, string>();
  for (const row of prefsRows ?? []) {
    if (row.user_id && row.timezone) {
      tzByUser.set(String(row.user_id), String(row.timezone));
    }
  }

  let sentCount = 0;
  let skippedCount = 0;

  for (const ev of rows) {
    // Atomic idempotent claim
    const { data: claimed } = await admin
      .from("calendar_events")
      .update({
        reminder_status: "PROCESSING",
        reminder_execution_id: metadata.executionId,
      })
      .eq("id", ev.id)
      .eq("status", "CONFIRMED")
      .eq("reminder_status", "PENDING")
      .is("reminded_at", null)
      .select("id")
      .maybeSingle();

    if (!claimed) continue;

    const tz = tzByUser.get(ev.user_id) ?? "America/Mexico_City";
    const { localDate, localTime } = formatInTimezone(ev.starts_at, tz);
    const catLabel = CALENDAR_CATEGORY_META[ev.category]?.label ?? "Agenda";

    const minsUntil = Math.max(
      0,
      Math.round((Date.parse(ev.starts_at) - now.getTime()) / 60_000)
    );
    const timingLabel = ev.all_day
      ? "Todo el día"
      : minsUntil <= 2
        ? `Ahora (${localTime})`
        : minsUntil < 60
          ? `A las ${localTime} (en ${minsUntil} min)`
          : `A las ${localTime}`;

    const bodyParts = [catLabel, timingLabel];
    if (ev.location.trim()) {
      bodyParts.push(ev.location.trim().slice(0, 80));
    }

    const isNonOwnerSaas = Boolean(ownerUserId && ev.user_id !== ownerUserId);
    const targetUrl = isNonOwnerSaas
      ? `/finanzas?tab=calendario&date=${localDate}&event=${ev.id}`
      : `/calendario?date=${localDate}&event=${ev.id}`;

    try {
      const pushRes = await sendPushToUser(ev.user_id, {
        title: `📅 ${ev.title}`,
        body: bodyParts.join(" · "),
        url: targetUrl,
        tag: `cal-${ev.id}`,
        urgency: "high",
        actionLabel: "Abrir calendario",
      });

      if (pushRes.reason === "no_subscriptions" || pushRes.sent > 0) {
        // Stamp SENT even when no push subscriptions exist so in-app NotificationBell still surfaces the reminder
        await admin
          .from("calendar_events")
          .update({
            reminder_status: "SENT",
            reminded_at: new Date().toISOString(),
          })
          .eq("id", ev.id);
        sentCount += 1;
      } else if (pushRes.reason === "vapid_not_configured") {
        await admin
          .from("calendar_events")
          .update({ reminder_status: "SKIPPED" })
          .eq("id", ev.id);
        skippedCount += 1;
      } else {
        // Transient push failure -> release back to PENDING for next sweep
        await admin
          .from("calendar_events")
          .update({ reminder_status: "PENDING" })
          .eq("id", ev.id);
      }
    } catch (err) {
      console.warn("[calendar-reminders] sendPushToUser failed:", err);
      await admin
        .from("calendar_events")
        .update({ reminder_status: "PENDING" })
        .eq("id", ev.id);
    }
  }

  console.info(
    "[calendar-reminders] sweep:",
    JSON.stringify({
      executionId: metadata.executionId,
      candidates: rows.length,
      sentCount,
      skippedCount,
    })
  );

  metric("calendar.reminders.swept", rows.length, { outcome: "success" });
  if (sentCount > 0) {
    metric("calendar.reminders.sent", sentCount, { outcome: "sent" });
  }
  if (skippedCount > 0) {
    metric("calendar.reminders.sent", skippedCount, { outcome: "skipped" });
  }
  metric(
    "calendar.reminders.duration_ms",
    Math.round(performance.now() - startedAt),
    { outcome: "success" }
  );
});
