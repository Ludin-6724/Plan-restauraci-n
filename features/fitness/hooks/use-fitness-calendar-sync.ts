"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CalendarEvent } from "@/features/calendar/types";
import type { FitnessRaceGoal } from "@/lib/types";
import { detectCalendarRaceCandidates } from "../engine/race-readiness";

/**
 * Bridges /ejercicio with /api/calendar/events:
 * 1) Reads upcoming calendar events (next 180d) to surface unlinked MTB/race events.
 * 2) Syncs any race goal created/edited inside /ejercicio into /calendario with an
 *    idempotent `source_ref` ("fit:race:<id>") and automatic 1-day Web Push reminder.
 */
export function useFitnessCalendarSync(
  existingGoals: FitnessRaceGoal[],
  todayIso: string,
  enabled: boolean
) {
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [syncingCalendar, setSyncingCalendar] = useState(false);

  const refreshCalendar = useCallback(async () => {
    if (!enabled) return;
    try {
      const from = new Date(`${todayIso}T00:00:00Z`);
      const to = new Date(from.getTime() + 180 * 86_400_000);
      const url = `/api/calendar/events?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
      const res = await fetch(url, { credentials: "same-origin" });
      if (!res.ok) return;
      const body = (await res.json()) as { events?: CalendarEvent[] };
      if (Array.isArray(body.events)) {
        setCalendarEvents(body.events);
      }
    } catch {
      // Offline or unauthenticated guest mode: stay silent
    }
  }, [enabled, todayIso]);

  useEffect(() => {
    let active = true;
    if (!enabled) return;
    const from = new Date(`${todayIso}T00:00:00Z`);
    const to = new Date(from.getTime() + 180 * 86_400_000);
    const url = `/api/calendar/events?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
    fetch(url, { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { events?: CalendarEvent[] } | null) => {
        if (active && Array.isArray(body?.events)) {
          setCalendarEvents(body.events);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [enabled, todayIso]);

  const candidates = useMemo(
    () => detectCalendarRaceCandidates(calendarEvents, existingGoals, todayIso),
    [calendarEvents, existingGoals, todayIso]
  );

  const syncRaceToCalendar = useCallback(
    async (goal: FitnessRaceGoal): Promise<string | null> => {
      if (!enabled) return goal.calendar_event_id ?? null;
      setSyncingCalendar(true);
      try {
        // Build local 06:00 start time on race_date
        const [y, m, d] = goal.race_date.split("-").map(Number);
        const startLocal = new Date(y!, (m || 1) - 1, d || 1, 6, 0, 0);
        const endLocal = new Date(startLocal.getTime() + 3 * 60 * 60_000);
        const metaLine = [
          goal.target_distance_km > 0 ? `${goal.target_distance_km} km` : null,
          goal.target_elevation_m > 0 ? `+${goal.target_elevation_m} m desnivel` : null,
        ]
          .filter(Boolean)
          .join(" · ");
        const notes = [metaLine ? `Meta MTB: ${metaLine}` : null, goal.notes?.trim() || null]
          .filter(Boolean)
          .join("\n");

        const res = await fetch("/api/calendar/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            title: goal.title,
            starts_at: startLocal.toISOString(),
            ends_at: endLocal.toISOString(),
            all_day: false,
            category: "salud",
            location: goal.location || "",
            notes,
            reminder_minutes_before: 1440,
            source_ref: `fit:race:${goal.id}`,
          }),
        });
        if (!res.ok) return goal.calendar_event_id ?? null;
        const body = (await res.json()) as { event?: { id?: string } };
        void refreshCalendar();
        return body.event?.id ?? goal.calendar_event_id ?? null;
      } catch {
        return goal.calendar_event_id ?? null;
      } finally {
        setSyncingCalendar(false);
      }
    },
    [enabled, refreshCalendar]
  );

  return {
    candidates,
    syncingCalendar,
    syncRaceToCalendar,
    refreshCalendar,
  };
}
