import { describe, expect, it } from "vitest";
import {
  buildMonthGridDays,
  buildWeekDays,
  computeReminderFields,
  computeSnoozeInterval,
  detectEventConflicts,
  expandRecurringIntervals,
  formatIsoWithClientOffset,
  groupEventsByLocalDay,
  normalizeSafeUrl,
  toLocalDateKey,
} from "../calendar-math";

describe("calendar-math", () => {
  it("computes deterministic reminder fields across statuses and presets", () => {
    const confirmed = computeReminderFields({
      startsAtIso: "2026-12-20T16:00:00.000Z",
      reminderMinutesBefore: 15,
      status: "CONFIRMED",
    });
    expect(confirmed).toEqual({
      remind_at: "2026-12-20T15:45:00.000Z",
      reminder_status: "PENDING",
      reminded_at: null,
    });

    const disabled = computeReminderFields({
      startsAtIso: "2026-12-20T16:00:00.000Z",
      reminderMinutesBefore: null,
      status: "CONFIRMED",
    });
    expect(disabled).toEqual({
      remind_at: null,
      reminder_status: "NONE",
      reminded_at: null,
    });

    const cancelled = computeReminderFields({
      startsAtIso: "2026-12-20T16:00:00.000Z",
      reminderMinutesBefore: 30,
      status: "CANCELLED",
    });
    expect(cancelled.reminder_status).toBe("NONE");
    expect(cancelled.remind_at).toBeNull();
  });

  it("detects true overlaps while allowing back-to-back events and ignoring cancelled/all-day", () => {
    const existing = [
      {
        id: "ev-1",
        title: "Junta de equipo",
        startsAt: "2026-12-20T15:00:00.000Z",
        endsAt: "2026-12-20T16:00:00.000Z",
        allDay: false,
        status: "CONFIRMED" as const,
      },
      {
        id: "ev-2",
        title: "Cancelada",
        startsAt: "2026-12-20T15:00:00.000Z",
        endsAt: "2026-12-20T16:00:00.000Z",
        allDay: false,
        status: "CANCELLED" as const,
      },
      {
        id: "ev-3",
        title: "Cierre fiscal",
        startsAt: "2026-12-20T00:00:00.000Z",
        endsAt: "2026-12-20T23:59:00.000Z",
        allDay: true,
        status: "CONFIRMED" as const,
      },
    ];

    // Overlapping 15:30–16:30 -> conflicts only with ev-1
    const overlap = detectEventConflicts({
      startsAtIso: "2026-12-20T15:30:00.000Z",
      endsAtIso: "2026-12-20T16:30:00.000Z",
      events: existing,
    });
    expect(overlap.map((e) => e.id)).toEqual(["ev-1"]);

    // Adjacent 16:00–17:00 -> zero conflicts
    const adjacent = detectEventConflicts({
      startsAtIso: "2026-12-20T16:00:00.000Z",
      endsAtIso: "2026-12-20T17:00:00.000Z",
      events: existing,
    });
    expect(adjacent).toHaveLength(0);

    // Self-excluded during reschedule -> zero conflicts
    const selfExcluded = detectEventConflicts({
      startsAtIso: "2026-12-20T15:15:00.000Z",
      endsAtIso: "2026-12-20T16:15:00.000Z",
      events: existing,
      excludeEventId: "ev-1",
    });
    expect(selfExcluded).toHaveLength(0);
  });

  it("builds Monday-first month and week grids cleanly", () => {
    const anchor = new Date(2026, 11, 19, 12, 0, 0); // Dec 19, 2026 (Saturday)
    const monthGrid = buildMonthGridDays(anchor);
    expect(monthGrid.length % 7).toBe(0);
    expect(monthGrid[0]!.getDay()).toBe(1); // Monday
    expect(monthGrid[monthGrid.length - 1]!.getDay()).toBe(0); // Sunday

    const weekDays = buildWeekDays(anchor);
    expect(weekDays).toHaveLength(7);
    expect(toLocalDateKey(weekDays[0]!)).toBe("2026-12-14");
    expect(toLocalDateKey(weekDays[6]!)).toBe("2026-12-20");
  });

  it("groups and sorts day events placing all-day items first", () => {
    const d1 = new Date(2026, 11, 20, 14, 0, 0).toISOString();
    const d1End = new Date(2026, 11, 20, 15, 0, 0).toISOString();
    const d2 = new Date(2026, 11, 20, 9, 0, 0).toISOString();
    const d2End = new Date(2026, 11, 20, 10, 0, 0).toISOString();
    const allDayStart = new Date(2026, 11, 20, 0, 0, 0).toISOString();
    const allDayEnd = new Date(2026, 11, 20, 23, 59, 0).toISOString();

    const map = groupEventsByLocalDay([
      { id: "late", starts_at: d1, ends_at: d1End, all_day: false },
      { id: "early", starts_at: d2, ends_at: d2End, all_day: false },
      { id: "day", starts_at: allDayStart, ends_at: allDayEnd, all_day: true },
    ]);

    expect(map.get("2026-12-20")?.map((e) => e.id)).toEqual(["day", "early", "late"]);
  });

  it("formats UTC timestamps with client timezone offset and sanitizes links safely", () => {
    // 2026-12-20T21:00:00Z with UTC-6 offset (+360 min) -> 2026-12-20 15:00
    expect(formatIsoWithClientOffset("2026-12-20T21:00:00.000Z", 360)).toEqual({
      date: "2026-12-20",
      time: "15:00",
    });

    expect(normalizeSafeUrl("https://meet.google.com/abc-defg-hij")).toBe(
      "https://meet.google.com/abc-defg-hij"
    );
    expect(normalizeSafeUrl("Zoom: https://zoom.us/j/123456")).toBe(
      "https://zoom.us/j/123456"
    );
    expect(normalizeSafeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeSafeUrl("Oficina central, piso 3")).toBeNull();
  });

  it("expands DAILY, WEEKLY, WEEKDAYS, and MONTHLY recurrence intervals and caps at 26", () => {
    const weekly = expandRecurringIntervals({
      startsAtIso: "2026-12-21T15:00:00.000Z", // Mon 09:00 UTC-6
      endsAtIso: "2026-12-21T16:00:00.000Z",
      freq: "WEEKLY",
      count: 4,
      clientTimezoneOffsetMin: 360,
    });
    expect(weekly).toHaveLength(4);
    expect(weekly[0]!.startsAtIso).toBe("2026-12-21T15:00:00.000Z");
    expect(weekly[1]!.startsAtIso).toBe("2026-12-28T15:00:00.000Z");
    expect(weekly[3]!.endsAtIso).toBe("2027-01-11T16:00:00.000Z");

    // Starting Friday -> WEEKDAYS skips Saturday & Sunday
    const weekdays = expandRecurringIntervals({
      startsAtIso: "2026-12-25T15:00:00.000Z", // Fri 09:00 UTC-6
      endsAtIso: "2026-12-25T15:30:00.000Z",
      freq: "WEEKDAYS",
      count: 3,
      clientTimezoneOffsetMin: 360,
    });
    expect(weekdays.map((i) => i.startsAtIso)).toEqual([
      "2026-12-25T15:00:00.000Z", // Fri
      "2026-12-28T15:00:00.000Z", // Mon
      "2026-12-29T15:00:00.000Z", // Tue
    ]);

    const capped = expandRecurringIntervals({
      startsAtIso: "2026-12-21T15:00:00.000Z",
      endsAtIso: "2026-12-21T15:30:00.000Z",
      freq: "DAILY",
      count: 99,
      clientTimezoneOffsetMin: 360,
    });
    expect(capped).toHaveLength(26);
  });

  it("computes snooze intervals for +15m, +1h, and tomorrow 09:00 preserving duration", () => {
    const nowMs = Date.parse("2026-12-20T15:00:00.000Z");
    const snooze15 = computeSnoozeInterval({
      currentStartsAtIso: "2026-12-20T14:00:00.000Z",
      currentEndsAtIso: "2026-12-20T14:45:00.000Z", // 45 min duration
      mode: "15m",
      nowMs,
    });
    expect(snooze15.startsAtIso).toBe("2026-12-20T15:15:00.000Z");
    expect(snooze15.endsAtIso).toBe("2026-12-20T16:00:00.000Z");

    const snooze60 = computeSnoozeInterval({
      currentStartsAtIso: "2026-12-20T14:00:00.000Z",
      currentEndsAtIso: "2026-12-20T14:30:00.000Z",
      mode: "60m",
      nowMs,
    });
    expect(snooze60.startsAtIso).toBe("2026-12-20T16:00:00.000Z");
    expect(snooze60.endsAtIso).toBe("2026-12-20T16:30:00.000Z");

    const snoozeTomorrow = computeSnoozeInterval({
      currentStartsAtIso: "2026-12-20T14:00:00.000Z",
      currentEndsAtIso: "2026-12-20T15:00:00.000Z",
      mode: "tomorrow_9am",
      nowMs,
    });
    const startDt = new Date(snoozeTomorrow.startsAtIso);
    const endDt = new Date(snoozeTomorrow.endsAtIso);
    expect(startDt.getHours()).toBe(9);
    expect(startDt.getMinutes()).toBe(0);
    expect(endDt.getTime() - startDt.getTime()).toBe(60 * 60_000);
  });
});
