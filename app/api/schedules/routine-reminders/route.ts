import { handleSchedule } from "@vercel/schedules";
import { createAdminClient } from "@/lib/supabase/admin";
import { isWebPushConfigured, sendPushToUser } from "@/lib/push/web-push";
import { MORNING_PILLAR_KEYS } from "@/lib/seeds/content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PILLAR_SET = new Set<string>(MORNING_PILLAR_KEYS);

interface LocalClock {
  localDate: string; // YYYY-MM-DD
  minutesOfDay: number; // 0..1439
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

  return {
    localDate: `${year}-${month}-${day}`,
    minutesOfDay: hourNum * 60 + minNum,
  };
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
  if (!isWebPushConfigured()) return;

  // Skip stale backfilled runs older than 50 minutes
  const now = new Date();
  if (now.getTime() - metadata.scheduledAt.getTime() > 50 * 60 * 1000) {
    return;
  }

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

  // Load recent daily_routines (last 2 UTC days covers every IANA timezone cleanly)
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const { data: recentRoutines } = await admin
    .from("daily_routines")
    .select("user_id, date, item_key, status")
    .in("user_id", [...allRelevantUserIds])
    .gte("date", twoDaysAgo);

  const routinesByUserDate = new Map<string, { item_key: string; status: string }[]>();
  for (const r of recentRoutines ?? []) {
    const k = `${r.user_id}::${r.date}`;
    const list = routinesByUserDate.get(k) ?? [];
    list.push({ item_key: r.item_key, status: r.status });
    routinesByUserDate.set(k, list);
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

    // A) Morning reminder (55-minute window to absorb Hobby 15m jitter + 30m cadence)
    if (
      subscribedSet.has(userId) &&
      prefs.morning_enabled &&
      pillarsDone < 5 &&
      inWindow(clock.minutesOfDay, prefs.morning_time, 55)
    ) {
      const claimed = await claimDeliverySlot({
        userId,
        kind: "morning_reminder",
        localDate: clock.localDate,
        subjectUserId: userId,
        executionId: metadata.executionId,
      });
      if (claimed) {
        const isInviteeOnly = partnerships.some((p) => p.invitee_user_id === userId) &&
          !partnerships.some((p) => p.owner_id === userId);
        const targetUrl = isInviteeOnly ? "/acompanar" : "/rutina";
        await sendPushToUser(userId, {
          title: "☀️ Tus 5 pilares te esperan",
          body: "Toma 25 min completos o 5–10 min en Modo mínimo. ¡Un día a la vez!",
          url: targetUrl,
          tag: `morning-${clock.localDate}`,
          urgency: "high",
          actionLabel: "Abrir rutina",
        });
      }
    }

    // B) Night Sanctuary reminder
    if (
      subscribedSet.has(userId) &&
      prefs.night_enabled &&
      !sanctuaryDone &&
      inWindow(clock.minutesOfDay, prefs.night_time, 55)
    ) {
      const claimed = await claimDeliverySlot({
        userId,
        kind: "night_sanctuary",
        localDate: clock.localDate,
        subjectUserId: userId,
        executionId: metadata.executionId,
      });
      if (claimed) {
        await sendPushToUser(userId, {
          title: "🌙 Santuario matutino (2 min)",
          body: "Deja tu espacio limpio, agua lista y teléfono en modo avión para despertar en calma mañana.",
          url: "/rutina?tab=entorno",
          tag: `sanctuary-${clock.localDate}`,
          urgency: "high",
          actionLabel: "Abrir rutina",
        });
      }
    }

    // C) Partner rescue alert when user is still at 0 checks past rescue time
    if (
      prefs.partner_rescue_enabled &&
      anyDone === 0 &&
      inWindow(clock.minutesOfDay, prefs.partner_rescue_time, 60)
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
        }
      }
    }
  }
});
