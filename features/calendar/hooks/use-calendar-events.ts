"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  CalendarCategory,
  CalendarEvent,
  CalendarEventStatus,
} from "../types";
import {
  combineLocalDateAndTimeToIso,
  type RecurrenceFrequency,
} from "../utils/calendar-math";
import type { MorningActionCommitment } from "@/lib/types";

export interface CalendarCreatePayload {
  title: string;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  category: CalendarCategory;
  location: string;
  notes: string;
  reminder_minutes_before: number | null;
  status?: CalendarEventStatus;
  source_ref?: string | null;
  recurrence?: {
    freq: RecurrenceFrequency;
    count?: number;
    tzOffsetMin?: number;
  };
}

export interface CalendarUpdatePayload {
  title?: string;
  starts_at?: string;
  ends_at?: string;
  all_day?: boolean;
  category?: CalendarCategory;
  location?: string;
  notes?: string;
  status?: CalendarEventStatus;
  reminder_minutes_before?: number | null;
}

export function openColibriAssistant(options?: { voice?: boolean }) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("bosque:open-colibri", {
      detail: { voice: Boolean(options?.voice) },
    })
  );
}

export function notifyCalendarUpdated() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("bosque:calendar-updated"));
}

/**
 * Mirrors a timed Pillar 4 Morning Ritual commitment into `public.calendar_events`
 * with a stable `source_ref` (`p4:<date>:<actionId>`) so it triggers Web Push at its exact hour.
 */
export async function syncMorningActionToCalendar(params: {
  date: string;
  action: MorningActionCommitment;
}): Promise<{ ok: boolean; error?: string }> {
  const title = params.action.action.trim();
  const time = params.action.time.trim();
  if (!title || !/^\d{2}:\d{2}$/.test(time)) {
    return { ok: false, error: "Agrega descripción y hora exacta (HH:MM)." };
  }

  const startsAtIso = combineLocalDateAndTimeToIso(params.date, time);
  const endsAtIso = new Date(Date.parse(startsAtIso) + 30 * 60_000).toISOString();
  const categoryByMorning: Record<MorningActionCommitment["category"], CalendarCategory> = {
    salud: "salud",
    relaciones: "personal",
    carrera: "empresa",
    otro: "enfoque",
  };

  try {
    const res = await fetch("/api/calendar/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        starts_at: startsAtIso,
        ends_at: endsAtIso,
        all_day: false,
        category: categoryByMorning[params.action.category] ?? "enfoque",
        location: "",
        notes: "Compromiso del Pilar 4 · Ritual matutino",
        reminder_minutes_before: 0,
        status: params.action.completed ? "COMPLETED" : "CONFIRMED",
        source_ref: `p4:${params.date}:${params.action.id}`,
      }),
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: payload.error || "No se pudo agendar en Calendario." };
    }
    notifyCalendarUpdated();
    return { ok: true };
  } catch {
    return { ok: false, error: "Error de red al enviar al calendario." };
  }
}

async function fetchCalendarEventsRange(params: {
  fromIso: string;
  toIso: string;
  includeCancelled: boolean;
  signal?: AbortSignal;
}): Promise<{ events: CalendarEvent[]; error: string | null }> {
  const qs = new URLSearchParams({
    from: params.fromIso,
    to: params.toIso,
    ...(params.includeCancelled ? { includeCancelled: "true" } : {}),
  });
  const res = await fetch(`/api/calendar/events?${qs.toString()}`, {
    cache: "no-store",
    signal: params.signal,
  });
  if (res.status === 401) {
    return { events: [], error: null };
  }
  const payload = (await res.json().catch(() => ({}))) as {
    events?: CalendarEvent[];
    error?: string;
  };
  if (!res.ok) {
    return {
      events: [],
      error: payload.error || "No se pudo cargar el calendario.",
    };
  }
  return { events: payload.events ?? [], error: null };
}

export function useCalendarEvents(params: {
  fromIso: string;
  toIso: string;
  includeCancelled?: boolean;
}) {
  const { fromIso, toIso, includeCancelled = false } = params;
  const rangeKey = `${fromIso}|${toIso}|${includeCancelled}`;
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loadedRangeKey, setLoadedRangeKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    fetchCalendarEventsRange({
      fromIso,
      toIso,
      includeCancelled,
      signal: controller.signal,
    })
      .then((result) => {
        if (!active) return;
        setEvents(result.events);
        setError(result.error);
        setLoadedRangeKey(rangeKey);
      })
      .catch((err: unknown) => {
        if (
          !active ||
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setError("Error de conexión al cargar tu agenda.");
        setLoadedRangeKey(rangeKey);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [fromIso, toIso, includeCancelled, rangeKey, refreshTick]);

  useEffect(() => {
    const onUpdated = () => {
      setRefreshTick((n) => n + 1);
    };
    window.addEventListener("bosque:calendar-updated", onUpdated);
    return () => window.removeEventListener("bosque:calendar-updated", onUpdated);
  }, []);

  const refresh = useCallback(() => {
    setRefreshTick((n) => n + 1);
  }, []);

  const loading = loadedRangeKey !== rangeKey;

  const createEvent = useCallback(
    async (input: CalendarCreatePayload): Promise<CalendarEvent> => {
      setSaving(true);
      try {
        const res = await fetch("/api/calendar/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          event?: CalendarEvent;
          error?: string;
        };
        if (!res.ok || !payload.event) {
          throw new Error(payload.error || "No se pudo guardar el evento.");
        }
        notifyCalendarUpdated();
        return payload.event;
      } finally {
        setSaving(false);
      }
    },
    []
  );

  const updateEvent = useCallback(
    async (eventId: string, patch: CalendarUpdatePayload): Promise<CalendarEvent> => {
      setSaving(true);
      try {
        const res = await fetch(`/api/calendar/events/${eventId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          event?: CalendarEvent;
          error?: string;
        };
        if (!res.ok || !payload.event) {
          throw new Error(payload.error || "No se pudo actualizar el evento.");
        }
        notifyCalendarUpdated();
        return payload.event;
      } finally {
        setSaving(false);
      }
    },
    []
  );

  const deleteEvent = useCallback(
    async (eventId: string, scope: "single" | "series" = "single"): Promise<void> => {
      setSaving(true);
      try {
        const qs = scope === "series" ? "?scope=series" : "";
        const res = await fetch(`/api/calendar/events/${eventId}${qs}`, {
          method: "DELETE",
        });
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          throw new Error(payload.error || "No se pudo eliminar el evento.");
        }
        notifyCalendarUpdated();
      } finally {
        setSaving(false);
      }
    },
    []
  );

  return {
    events,
    loading,
    error,
    saving,
    refresh,
    createEvent,
    updateEvent,
    deleteEvent,
  };
}
