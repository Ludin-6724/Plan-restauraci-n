import {
  addDays,
  endOfMonth,
  endOfWeek,
  format,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { es } from "date-fns/locale";
import type {
  CalendarEventStatus,
  CalendarReminderStatus,
} from "../types";

export interface MinimalCalendarInterval {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  status: CalendarEventStatus;
}

export interface ComputedReminderFields {
  remind_at: string | null;
  reminder_status: CalendarReminderStatus;
  reminded_at: string | null;
}

/**
 * Deterministically computes reminder schedule columns whenever an event is
 * created, rescheduled, completed, or cancelled.
 */
export function computeReminderFields(params: {
  startsAtIso: string;
  reminderMinutesBefore: number | null | undefined;
  status: CalendarEventStatus;
}): ComputedReminderFields {
  const { startsAtIso, reminderMinutesBefore, status } = params;
  if (
    status !== "CONFIRMED" ||
    reminderMinutesBefore === null ||
    reminderMinutesBefore === undefined ||
    !Number.isFinite(reminderMinutesBefore) ||
    reminderMinutesBefore < 0
  ) {
    return {
      remind_at: null,
      reminder_status: "NONE",
      reminded_at: null,
    };
  }

  const startMs = Date.parse(startsAtIso);
  if (Number.isNaN(startMs)) {
    return {
      remind_at: null,
      reminder_status: "NONE",
      reminded_at: null,
    };
  }

  const clampedMins = Math.min(10080, Math.max(0, Math.round(reminderMinutesBefore)));
  const remindAtIso = new Date(startMs - clampedMins * 60_000).toISOString();
  return {
    remind_at: remindAtIso,
    reminder_status: "PENDING",
    reminded_at: null,
  };
}

/**
 * Finds confirmed, timed events whose [startsAt, endsAt) strictly overlaps the
 * candidate interval. Adjacent back-to-back events (e.g. 10:00-11:00 and 11:00-12:00)
 * do NOT count as conflicts.
 */
export function detectEventConflicts<T extends MinimalCalendarInterval>(params: {
  startsAtIso: string;
  endsAtIso: string;
  allDay?: boolean;
  events: T[];
  excludeEventId?: string | null;
}): T[] {
  if (params.allDay) return [];
  const startMs = Date.parse(params.startsAtIso);
  const endMs = Date.parse(params.endsAtIso);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return [];
  }

  return params.events.filter((ev) => {
    if (params.excludeEventId && ev.id === params.excludeEventId) return false;
    if (ev.status !== "CONFIRMED" || ev.allDay) return false;
    const evStart = Date.parse(ev.startsAt);
    const evEnd = Date.parse(ev.endsAt);
    if (Number.isNaN(evStart) || Number.isNaN(evEnd)) return false;
    return startMs < evEnd && endMs > evStart;
  });
}

/**
 * Formats a Date into local YYYY-MM-DD without UTC drift.
 */
export function toLocalDateKey(input: Date | string): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Builds Monday-first calendar grid dates spanning full weeks around `monthAnchor`.
 */
export function buildMonthGridDays(monthAnchor: Date): Date[] {
  const firstDay = startOfMonth(monthAnchor);
  const lastDay = endOfMonth(monthAnchor);
  const gridStart = startOfWeek(firstDay, { weekStartsOn: 1 });
  const gridEnd = endOfWeek(lastDay, { weekStartsOn: 1 });

  const days: Date[] = [];
  let cursor = gridStart;
  while (cursor <= gridEnd) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return days;
}

/**
 * Builds the 7 local Dates (Monday..Sunday) for the week containing `anchorDate`.
 */
export function buildWeekDays(anchorDate: Date): Date[] {
  const monday = startOfWeek(anchorDate, { weekStartsOn: 1 });
  return Array.from({ length: 7 }, (_, idx) => addDays(monday, idx));
}

/**
 * Groups events into a Map keyed by local `YYYY-MM-DD`.
 * Multi-day events appear on every day they span (capped at 31 days for safety).
 */
export function groupEventsByLocalDay<
  T extends { starts_at: string; ends_at: string; all_day: boolean },
>(events: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();

  const push = (key: string, ev: T) => {
    const existing = map.get(key);
    if (existing) existing.push(ev);
    else map.set(key, [ev]);
  };

  for (const ev of events) {
    const start = new Date(ev.starts_at);
    const end = new Date(ev.ends_at);
    if (Number.isNaN(start.getTime())) continue;

    if (Number.isNaN(end.getTime()) || end <= start) {
      push(toLocalDateKey(start), ev);
      continue;
    }

    const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    // Subtract 1ms from end so an event ending cleanly at 00:00 next day does not spill over
    const adjustedEnd = new Date(Math.max(start.getTime(), end.getTime() - 1));
    const endDay = new Date(
      adjustedEnd.getFullYear(),
      adjustedEnd.getMonth(),
      adjustedEnd.getDate()
    );

    let cursor = startDay;
    let guard = 0;
    while (cursor <= endDay && guard < 31) {
      push(toLocalDateKey(cursor), ev);
      cursor = addDays(cursor, 1);
      guard += 1;
    }
  }

  for (const [, list] of map) {
    list.sort((a, b) => {
      if (a.all_day !== b.all_day) return a.all_day ? -1 : 1;
      return Date.parse(a.starts_at) - Date.parse(b.starts_at);
    });
  }

  return map;
}

/**
 * Formats an event's start/end time range in 24h local display (or "Todo el día").
 */
export function formatEventTimeRange(
  startsAtIso: string,
  endsAtIso: string,
  allDay: boolean
): string {
  if (allDay) return "Todo el día";
  const start = new Date(startsAtIso);
  const end = new Date(endsAtIso);
  if (Number.isNaN(start.getTime())) return "—";
  const startStr = format(start, "HH:mm", { locale: es });
  if (Number.isNaN(end.getTime()) || end <= start) return startStr;
  const endStr = format(end, "HH:mm", { locale: es });
  return `${startStr}–${endStr}`;
}

/**
 * Formats an ISO timestamp into a concise local wall-clock string using a JS
 * `getTimezoneOffset()` value (minutes west of UTC; e.g. 360 for America/Mexico_City).
 */
export function formatIsoWithClientOffset(
  iso: string,
  clientTimezoneOffsetMin: number
): { date: string; time: string } | null {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const shifted = new Date(ms - clientTimezoneOffsetMin * 60_000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  return { date: `${y}-${m}-${d}`, time: `${hh}:${mm}` };
}

/**
 * Extracts a safe http/https URL if the location text is or contains a link.
 * Explicitly rejects non-http protocols (e.g. `javascript:`, `data:`).
 */
export function normalizeSafeUrl(rawLocation: string | null | undefined): string | null {
  const trimmed = (rawLocation ?? "").trim();
  if (!trimmed) return null;
  const match = /https?:\/\/[^\s<>"{}|\\^`[\]]+/i.exec(trimmed);
  if (!match) return null;
  try {
    const parsed = new URL(match[0]);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Converts a local Date + HH:MM string into a valid UTC ISO string.
 */
export function combineLocalDateAndTimeToIso(dateYmd: string, timeHHMM: string): string {
  const [y, m, d] = dateYmd.split("-").map(Number);
  const [hh, mm] = timeHHMM.split(":").map(Number);
  const dt = new Date(y!, (m ?? 1) - 1, d ?? 1, hh ?? 9, mm ?? 0, 0, 0);
  return dt.toISOString();
}

export type RecurrenceFrequency = "NONE" | "DAILY" | "WEEKLY" | "WEEKDAYS" | "MONTHLY";

/**
 * Expands a starting UTC ISO timestamp into up to `count` recurring occurrences (capped at 26).
 * Preserves time-of-day in UTC offset terms (safe for non-DST zones like Guatemala/Mexico).
 */
export function expandRecurringIntervals(params: {
  startsAtIso: string;
  endsAtIso: string;
  freq: RecurrenceFrequency;
  count?: number | null;
  clientTimezoneOffsetMin?: number;
}): Array<{ startsAtIso: string; endsAtIso: string }> {
  const { startsAtIso, endsAtIso, freq } = params;
  const startMs = Date.parse(startsAtIso);
  const endMs = Date.parse(endsAtIso);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return [];
  const durationMs = Math.max(0, endMs - startMs);

  if (freq === "NONE") {
    return [{ startsAtIso: new Date(startMs).toISOString(), endsAtIso: new Date(startMs + durationMs).toISOString() }];
  }

  const defaultCount = freq === "DAILY" ? 7 : freq === "WEEKDAYS" ? 10 : freq === "MONTHLY" ? 6 : 8;
  const total = Math.max(2, Math.min(26, Math.round(params.count ?? defaultCount)));
  const tzOffsetMs = (params.clientTimezoneOffsetMin ?? 360) * 60_000;

  const results: Array<{ startsAtIso: string; endsAtIso: string }> = [];
  // Track in local wall-clock UTC projection so weekday/month arithmetic aligns with local calendar days
  let cursorLocal = new Date(startMs - tzOffsetMs);

  let guard = 0;
  while (results.length < total && guard < 120) {
    guard += 1;
    const utcStartMs = cursorLocal.getTime() + tzOffsetMs;
    const dayOfWeek = cursorLocal.getUTCDay();
    if (freq !== "WEEKDAYS" || (dayOfWeek >= 1 && dayOfWeek <= 5)) {
      results.push({
        startsAtIso: new Date(utcStartMs).toISOString(),
        endsAtIso: new Date(utcStartMs + durationMs).toISOString(),
      });
    }

    const next = new Date(cursorLocal.getTime());
    if (freq === "DAILY" || freq === "WEEKDAYS") {
      next.setUTCDate(next.getUTCDate() + 1);
    } else if (freq === "WEEKLY") {
      next.setUTCDate(next.getUTCDate() + 7);
    } else if (freq === "MONTHLY") {
      next.setUTCMonth(next.getUTCMonth() + 1);
    }
    cursorLocal = next;
  }

  return results;
}

/**
 * Computes a snoozed future start/end interval for a calendar reminder.
 */
export function computeSnoozeInterval(params: {
  currentStartsAtIso: string;
  currentEndsAtIso: string;
  mode: "15m" | "60m" | "tomorrow_9am";
  nowMs?: number;
}): { startsAtIso: string; endsAtIso: string } {
  const now = params.nowMs ?? Date.now();
  const prevStart = Date.parse(params.currentStartsAtIso);
  const prevEnd = Date.parse(params.currentEndsAtIso);
  const durationMs =
    !Number.isNaN(prevStart) && !Number.isNaN(prevEnd) && prevEnd > prevStart
      ? prevEnd - prevStart
      : 30 * 60_000;

  let nextStartMs: number;
  if (params.mode === "15m") {
    nextStartMs = now + 15 * 60_000;
  } else if (params.mode === "60m") {
    nextStartMs = now + 60 * 60_000;
  } else {
    const dt = new Date(now);
    dt.setDate(dt.getDate() + 1);
    dt.setHours(9, 0, 0, 0);
    nextStartMs = dt.getTime();
  }

  return {
    startsAtIso: new Date(nextStartMs).toISOString(),
    endsAtIso: new Date(nextStartMs + durationMs).toISOString(),
  };
}
