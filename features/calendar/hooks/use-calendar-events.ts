"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  CalendarCategory,
  CalendarEvent,
  CalendarEventStatus,
} from "../types";

export interface CalendarCreatePayload {
  title: string;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  category: CalendarCategory;
  location: string;
  notes: string;
  reminder_minutes_before: number | null;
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

  const deleteEvent = useCallback(async (eventId: string): Promise<void> => {
    setSaving(true);
    try {
      const res = await fetch(`/api/calendar/events/${eventId}`, {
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
  }, []);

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
