import { handleSchedule } from "@vercel/schedules";
import { metric } from "@vercel/functions";
import { createAdminClient } from "@/lib/supabase/admin";
import { isWebPushConfigured, sendPushToUser } from "@/lib/push/web-push";
import { MORNING_PILLAR_KEYS } from "@/lib/seeds/content";
import {
  buildMorningBriefNotification,
  buildNightClosureNotification,
  type BriefingEventPreview,
} from "@/features/notifications/utils/briefing-copy";
import { computeCreditCardCycle, diffDaysYmd } from "@/features/finance/engine/billing-cycle";
import type { FinanceAccount } from "@/features/finance/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PILLAR_SET = new Set<string>(MORNING_PILLAR_KEYS);

interface LocalClock {
  localDate: string; // YYYY-MM-DD
  minutesOfDay: number; // 0..1439
  hhmm: string; // HH:MM
}

function getLocalClock(now: Date, timeZone: string): LocalClock {
  let tz = timeZone;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    tz = "America/Mexico_City";
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hourNum = Number(get("hour")) % 24;
  const minNum = Number(get("minute"));
  const hh = String(hourNum).padStart(2, "0");
  const mm = String(minNum).padStart(2, "0");

  return {
    localDate: `${year}-${month}-${day}`,
    minutesOfDay: hourNum * 60 + minNum,
    hhmm: `${hh}:${mm}`,
  };
}

function addDaysIso(dateIso: string, days: number): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  return dt.toISOString().slice(0, 10);
}

function weekStartForIso(dateIso: string): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const day = dt.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

function parseHHMM(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 6 * 60 + 30;
  return h * 60 + m;
}

function inWindow(nowMin: number, targetHHMM: string, windowMins: number): boolean {
  const target = parseHHMM(targetHHMM);
  const diff = nowMin - target;
  return diff >= 0 && diff <= windowMins;
}

async function claimDeliverySlot(params: {
  userId: string;
  kind: "morning_reminder" | "night_sanctuary" | "partner_rescue";
  localDate: string;
  subjectUserId: string;
  executionId: string;
}): Promise<boolean> {
  const admin = createAdminClient();
  const { error } = await admin.from("push_delivery_log").insert({
    user_id: params.userId,
    kind: params.kind,
    local_date: params.localDate,
    subject_user_id: params.subjectUserId,
    execution_id: params.executionId,
  });
  // Unique violation (23505) means already delivered today -> skip cleanly
  if (error) {
    if (error.code === "23505") return false;
    console.warn("[routine-reminders] claimDeliverySlot error:", error.message);
    return false;
  }
  return true;
}

export const POST = handleSchedule(async (metadata) => {
  const startedAt = performance.now();
  if (!isWebPushConfigured()) return;

  // Skip stale backfilled runs older than 50 minutes
  const now = new Date();
  if (now.getTime() - metadata.scheduledAt.getTime() > 50 * 60 * 1000) {
    return;
  }

  let morningSent = 0;
  let nightSent = 0;
  let rescueSent = 0;

  try {
    const admin = createAdminClient();

    // 1. Find all users with at least one active push subscription
    const { data: subRows } = await admin
      .from("push_subscriptions")
      .select("user_id");

    const subscribedUserIds = [...new Set((subRows ?? []).map((r) => r.user_id as string))];
    if (subscribedUserIds.length === 0) return;

    // 2. Load preferences and active partnerships
    const [prefsRes, partnershipsRes] = await Promise.all([
      admin.from("push_preferences").select("*").in("user_id", subscribedUserIds),
      admin
        .from("routine_invitations")
        .select("id, token, owner_id, owner_display_name, invitee_user_id, invitee_display_name, invitee_email")
        .eq("status", "accepted")
        .is("revoked_at", null),
    ]);

    const prefsByUser = new Map<
      string,
      {
        timezone: string;
        morning_enabled: boolean;
        morning_time: string;
        night_enabled: boolean;
        night_time: string;
        partner_rescue_enabled: boolean;
        partner_rescue_time: string;
      }
    >();

    for (const row of prefsRes.data ?? []) {
      prefsByUser.set(row.user_id, row);
    }

    const partnerships = partnershipsRes.data ?? [];
    const subscribedSet = new Set(subscribedUserIds);

    // Also check owners whose partners are subscribed (for partner_rescue even if owner isn't subscribed)
    const allRelevantUserIds = new Set<string>(subscribedUserIds);
    for (const p of partnerships) {
      if (p.invitee_user_id && subscribedSet.has(p.invitee_user_id)) {
        allRelevantUserIds.add(p.owner_id);
      }
    }

    // Load recent daily_routines + dynamic briefing context in one parallel batch (zero LLM tokens)
    const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const eightDaysAgo = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const eventsFromIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const eventsToIso = new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString();
    const alertsToIso = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

    const [routinesRes, eventsRes, weeklyRes, journalRes, alertsRes, finCardsRes, finRecRes] = await Promise.all([
      admin
        .from("daily_routines")
        .select("user_id, date, item_key, status")
        .in("user_id", [...allRelevantUserIds])
        .gte("date", twoDaysAgo),
      admin
        .from("calendar_events")
        .select("user_id, title, starts_at, ends_at, all_day")
        .in("user_id", subscribedUserIds)
        .eq("status", "CONFIRMED")
        .gte("ends_at", eventsFromIso)
        .lte("starts_at", eventsToIso)
        .order("starts_at", { ascending: true }),
      admin
        .from("software_weekly")
        .select("user_id, week_start, deliverable_text, done")
        .in("user_id", subscribedUserIds)
        .gte("week_start", eightDaysAgo),
      admin
        .from("journal_entries")
        .select("user_id, date")
        .in("user_id", subscribedUserIds)
        .gte("date", twoDaysAgo),
      admin
        .from("options_alerts")
        .select("user_id, scheduled_for")
        .in("user_id", subscribedUserIds)
        .eq("status", "PENDING")
        .lte("scheduled_for", alertsToIso),
      admin
        .from("finance_accounts")
        .select(
          "user_id, account_type, current_balance, credit_limit, statement_balance, cut_off_day, payment_due_day, last_paid_cycle_key"
        )
        .in("user_id", subscribedUserIds)
        .in("account_type", ["credit_card", "loan"])
        .eq("is_active", true),
      admin
        .from("finance_recurring_items")
        .select("user_id, kind, next_due_date")
        .in("user_id", subscribedUserIds)
        .eq("status", "active")
        .neq("kind", "income"),
    ]);

    const routinesByUserDate = new Map<string, { item_key: string; status: string }[]>();
    for (const r of routinesRes.data ?? []) {
      const k = `${r.user_id}::${r.date}`;
      const list = routinesByUserDate.get(k) ?? [];
      list.push({ item_key: r.item_key, status: r.status });
      routinesByUserDate.set(k, list);
    }

    const eventsByUser = new Map<
      string,
      Array<{ title: string; starts_at: string; ends_at: string; all_day: boolean }>
    >();
    for (const ev of eventsRes.data ?? []) {
      const uid = ev.user_id as string;
      const list = eventsByUser.get(uid) ?? [];
      list.push({
        title: String(ev.title ?? ""),
        starts_at: String(ev.starts_at ?? ""),
        ends_at: String(ev.ends_at ?? ""),
        all_day: Boolean(ev.all_day),
      });
      eventsByUser.set(uid, list);
    }

    const weeklyByUserWeek = new Map<string, { deliverable_text: string; done: boolean }>();
    for (const w of weeklyRes.data ?? []) {
      weeklyByUserWeek.set(`${w.user_id}::${w.week_start}`, {
        deliverable_text: String(w.deliverable_text ?? ""),
        done: Boolean(w.done),
      });
    }

    const journalUserDates = new Set<string>();
    for (const j of journalRes.data ?? []) {
      journalUserDates.add(`${j.user_id}::${j.date}`);
    }

    const alertsByUser = new Map<string, string[]>();
    for (const a of alertsRes.data ?? []) {
      const uid = a.user_id as string;
      const list = alertsByUser.get(uid) ?? [];
      if (a.scheduled_for) list.push(String(a.scheduled_for));
      alertsByUser.set(uid, list);
    }

    const finCardsByUser = new Map<string, Array<Record<string, unknown>>>();
    for (const c of (finCardsRes.data ?? []) as Array<Record<string, unknown>>) {
      const uid = String(c.user_id);
      const list = finCardsByUser.get(uid) ?? [];
      list.push(c);
      finCardsByUser.set(uid, list);
    }

    const finRecByUser = new Map<string, string[]>();
    for (const r of (finRecRes.data ?? []) as Array<Record<string, unknown>>) {
      const uid = String(r.user_id);
      const list = finRecByUser.get(uid) ?? [];
      if (r.next_due_date) list.push(String(r.next_due_date));
      finRecByUser.set(uid, list);
    }

    for (const userId of allRelevantUserIds) {
      const prefs = prefsByUser.get(userId) ?? {
        timezone: "America/Mexico_City",
        morning_enabled: true,
        morning_time: "06:30",
        night_enabled: true,
        night_time: "21:30",
        partner_rescue_enabled: true,
        partner_rescue_time: "11:30",
      };

      const clock = getLocalClock(now, prefs.timezone);
      const todayRows = routinesByUserDate.get(`${userId}::${clock.localDate}`) ?? [];
      const doneRows = todayRows.filter((r) => r.status === "done" || r.status === "partial");
      const pillarsDone = doneRows.filter((r) => PILLAR_SET.has(r.item_key)).length;
      const anyDone = doneRows.length;
      const sanctuaryDone = doneRows.some((r) => r.item_key === "santuario_nocturno");

      const userEvents = eventsByUser.get(userId) ?? [];
      const tomorrowIso = addDaysIso(clock.localDate, 1);

      // A) Dynamic Morning Brief (65-minute window to cover hourly cadence + schedule jitter)
      if (
        subscribedSet.has(userId) &&
        prefs.morning_enabled &&
        pillarsDone < 5 &&
        inWindow(clock.minutesOfDay, prefs.morning_time, 65)
      ) {
        const claimed = await claimDeliverySlot({
          userId,
          kind: "morning_reminder",
          localDate: clock.localDate,
          subjectUserId: userId,
          executionId: metadata.executionId,
        });
        if (claimed) {
          const isInviteeOnly =
            partnerships.some((p) => p.invitee_user_id === userId) &&
            !partnerships.some((p) => p.owner_id === userId);

          const todayEvents: BriefingEventPreview[] = [];
          for (const ev of userEvents) {
            const startDate = new Date(ev.starts_at);
            const endMs = Date.parse(ev.ends_at);
            if (Number.isNaN(startDate.getTime())) continue;
            const evClock = getLocalClock(startDate, prefs.timezone);
            if (evClock.localDate !== clock.localDate) continue;
            if (!ev.all_day && !Number.isNaN(endMs) && endMs < now.getTime()) continue;
            todayEvents.push({
              title: ev.title,
              localTimeLabel: ev.all_day ? null : evClock.hhmm,
              allDay: ev.all_day,
            });
          }

          const weekKey = `${userId}::${weekStartForIso(clock.localDate)}`;
          const weeklyGoal = weeklyByUserWeek.get(weekKey);
          const activeGoal =
            weeklyGoal && !weeklyGoal.done && weeklyGoal.deliverable_text.trim()
              ? weeklyGoal.deliverable_text.trim()
              : null;

          const pendingAlertsToday = (alertsByUser.get(userId) ?? []).filter((iso) => {
            const dt = new Date(iso);
            if (Number.isNaN(dt.getTime())) return false;
            return getLocalClock(dt, prefs.timezone).localDate === clock.localDate;
          }).length;

          let urgentFinancePaymentsCount = 0;
          for (const rawCard of finCardsByUser.get(userId) ?? []) {
            const cyc = computeCreditCardCycle(
              {
                account_type: rawCard.account_type as FinanceAccount["account_type"],
                current_balance: Number(rawCard.current_balance ?? 0),
                credit_limit: rawCard.credit_limit !== null ? Number(rawCard.credit_limit) : null,
                statement_balance:
                  rawCard.statement_balance !== null ? Number(rawCard.statement_balance) : null,
                cut_off_day: rawCard.cut_off_day !== null ? Number(rawCard.cut_off_day) : null,
                payment_due_day:
                  rawCard.payment_due_day !== null ? Number(rawCard.payment_due_day) : null,
                last_paid_cycle_key: String(rawCard.last_paid_cycle_key ?? ""),
              },
              clock.localDate
            );
            if (cyc && !cyc.isPaidThisCycle && cyc.daysUntilDue !== null && cyc.daysUntilDue <= 2) {
              urgentFinancePaymentsCount += 1;
            }
          }
          for (const dueDate of finRecByUser.get(userId) ?? []) {
            const d = diffDaysYmd(clock.localDate, dueDate);
            if (d >= 0 && d <= 1) urgentFinancePaymentsCount += 1;
          }

          const copy = buildMorningBriefNotification({
            pillarsDone,
            todayEvents,
            weeklyDeliverable: activeGoal,
            pendingAlertsCount: pendingAlertsToday,
            urgentFinancePaymentsCount,
            isInviteeOnly,
          });

          await sendPushToUser(userId, {
            title: copy.title,
            body: copy.body,
            url: copy.url,
            tag: `morning-${clock.localDate}`,
            urgency: "high",
            actionLabel: copy.actionLabel,
          });
          morningSent += 1;
        }
      }

      // B) Dynamic Evening Closure & Night Sanctuary reminder
      if (
        subscribedSet.has(userId) &&
        prefs.night_enabled &&
        !sanctuaryDone &&
        inWindow(clock.minutesOfDay, prefs.night_time, 65)
      ) {
        const claimed = await claimDeliverySlot({
          userId,
          kind: "night_sanctuary",
          localDate: clock.localDate,
          subjectUserId: userId,
          executionId: metadata.executionId,
        });
        if (claimed) {
          let tomorrowFirstEvent: BriefingEventPreview | null = null;
          for (const ev of userEvents) {
            const startDate = new Date(ev.starts_at);
            if (Number.isNaN(startDate.getTime())) continue;
            const evClock = getLocalClock(startDate, prefs.timezone);
            if (evClock.localDate === tomorrowIso) {
              tomorrowFirstEvent = {
                title: ev.title,
                localTimeLabel: ev.all_day ? null : evClock.hhmm,
                allDay: ev.all_day,
              };
              break;
            }
          }

          const copy = buildNightClosureNotification({
            pillarsDone,
            journalDoneToday: journalUserDates.has(`${userId}::${clock.localDate}`),
            tomorrowFirstEvent,
          });

          await sendPushToUser(userId, {
            title: copy.title,
            body: copy.body,
            url: copy.url,
            tag: `sanctuary-${clock.localDate}`,
            urgency: "high",
            actionLabel: copy.actionLabel,
          });
          nightSent += 1;
        }
      }

      // C) Partner rescue alert when user is still at 0 checks past rescue time
      if (
        prefs.partner_rescue_enabled &&
        anyDone === 0 &&
        inWindow(clock.minutesOfDay, prefs.partner_rescue_time, 65)
      ) {
        const ownerPartnerships = partnerships.filter(
          (p) => p.owner_id === userId && p.invitee_user_id && subscribedSet.has(p.invitee_user_id)
        );

        for (const p of ownerPartnerships) {
          const partnerUserId = p.invitee_user_id as string;
          const claimed = await claimDeliverySlot({
            userId: partnerUserId,
            kind: "partner_rescue",
            localDate: clock.localDate,
            subjectUserId: userId,
            executionId: metadata.executionId,
          });
          if (claimed) {
            const ownerName = p.owner_display_name || "Tu acompañante";
            await sendPushToUser(partnerUserId, {
              title: `👀 ${ownerName} aún no inicia sus pilares hoy`,
              body: "Entra a enviarle un ánimo rápido 💪 para ayudarle a arrancar.",
              url: `/acompanar/${p.token}`,
              tag: `rescue-${userId}-${clock.localDate}`,
              urgency: "high",
              actionLabel: "Enviar ánimo",
            });
            rescueSent += 1;
          }
        }
      }
    }

    if (morningSent > 0) {
      metric("routine_reminders.sent", morningSent, { kind: "morning_brief" });
    }
    if (nightSent > 0) {
      metric("routine_reminders.sent", nightSent, { kind: "night_closure" });
    }
    if (rescueSent > 0) {
      metric("routine_reminders.sent", rescueSent, { kind: "partner_rescue" });
    }
  } finally {
    metric("routine_reminders.duration_ms", Math.round(performance.now() - startedAt));
  }
});
