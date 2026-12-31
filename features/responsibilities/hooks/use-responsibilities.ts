"use client";

import { useCallback, useEffect, useState } from "react";
import { todayISO } from "@/lib/plan-calendar";
import type { CalendarCategory } from "@/features/calendar/types";
import type {
  ResponsibilityHorizon,
  ResponsibilityItem,
  ResponsibilityJournalBlock,
  ResponsibilitySource,
  ResponsibilityStatus,
} from "../types";

export const RESPONSIBILITIES_UPDATED_EVENT = "bosque:responsibilities-updated";

export function notifyResponsibilitiesUpdated() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(RESPONSIBILITIES_UPDATED_EVENT));
}

export interface ResponsibilityCreatePayload {
  title: string;
  notes?: string;
  horizon?: ResponsibilityHorizon;
  due_date?: string | null;
  target_week_start?: string | null;
  target_month?: string | null;
  category?: CalendarCategory;
  source_journal_id?: string | null;
  source_journal_date?: string | null;
  source_journal_block?: ResponsibilityJournalBlock;
  source?: ResponsibilitySource;
}

export interface ResponsibilityUpdatePayload {
  title?: string;
  notes?: string;
  horizon?: ResponsibilityHorizon;
  due_date?: string | null;
  target_week_start?: string | null;
  target_month?: string | null;
  category?: CalendarCategory;
  status?: ResponsibilityStatus;
}

async function fetchResponsibilities(params: {
  includeDone: boolean;
  signal?: AbortSignal;
}): Promise<{ items: ResponsibilityItem[]; error: string | null }> {
  const qs = new URLSearchParams();
  if (!params.includeDone) qs.set("includeDone", "false");
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await fetch(`/api/responsibilities${suffix}`, {
    cache: "no-store",
    signal: params.signal,
  });
  if (res.status === 401) {
    return { items: [], error: null };
  }
  const payload = (await res.json().catch(() => ({}))) as {
    items?: ResponsibilityItem[];
    error?: string;
  };
  if (!res.ok) {
    return {
      items: [],
      error: payload.error || "No se pudieron cargar las responsabilidades.",
    };
  }
  return { items: payload.items ?? [], error: null };
}

export function useResponsibilities(options?: {
  enabled?: boolean;
  includeDone?: boolean;
}) {
  const enabled = options?.enabled !== false;
  const includeDone = options?.includeDone !== false;
  const [items, setItems] = useState<ResponsibilityItem[]>([]);
  const [loaded, setLoaded] = useState(!enabled);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const controller = new AbortController();
    let active = true;

    fetchResponsibilities({ includeDone, signal: controller.signal })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setError(res.error);
        setLoaded(true);
      })
      .catch((err: unknown) => {
        if (
          !active ||
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setError("Error de conexión al cargar tus responsabilidades.");
        setLoaded(true);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [enabled, includeDone, refreshTick]);

  useEffect(() => {
    if (!enabled) return;
    const onUpdated = () => setRefreshTick((n) => n + 1);
    window.addEventListener(RESPONSIBILITIES_UPDATED_EVENT, onUpdated);
    return () =>
      window.removeEventListener(RESPONSIBILITIES_UPDATED_EVENT, onUpdated);
  }, [enabled]);

  const refresh = useCallback(() => {
    setRefreshTick((n) => n + 1);
  }, []);

  const createResponsibility = useCallback(
    async (input: ResponsibilityCreatePayload): Promise<ResponsibilityItem> => {
      setSaving(true);
      try {
        const res = await fetch("/api/responsibilities", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...input,
            client_date: todayISO(),
            tz_offset_min: new Date().getTimezoneOffset(),
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          item?: ResponsibilityItem;
          error?: string;
        };
        if (!res.ok || !payload.item) {
          throw new Error(
            payload.error || "No se pudo guardar la responsabilidad."
          );
        }
        setItems((prev) => [payload.item!, ...prev]);
        notifyResponsibilitiesUpdated();
        return payload.item;
      } finally {
        setSaving(false);
      }
    },
    []
  );

  const updateResponsibility = useCallback(
    async (
      id: string,
      patch: ResponsibilityUpdatePayload
    ): Promise<ResponsibilityItem> => {
      setSaving(true);
      try {
        const res = await fetch(`/api/responsibilities/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...patch,
            client_date: todayISO(),
            tz_offset_min: new Date().getTimezoneOffset(),
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          item?: ResponsibilityItem;
          error?: string;
        };
        if (!res.ok || !payload.item) {
          throw new Error(
            payload.error || "No se pudo actualizar la responsabilidad."
          );
        }
        setItems((prev) =>
          prev.map((it) => (it.id === id ? payload.item! : it))
        );
        notifyResponsibilitiesUpdated();
        return payload.item;
      } finally {
        setSaving(false);
      }
    },
    []
  );

  const toggleComplete = useCallback(
    async (item: ResponsibilityItem): Promise<ResponsibilityItem> => {
      const nextStatus: ResponsibilityStatus =
        item.status === "done" ? "pending" : "done";
      const optimisticCompletedAt =
        nextStatus === "done" ? new Date().toISOString() : null;

      // Optimistic update for instant checkbox response
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? {
                ...it,
                status: nextStatus,
                completed_at: optimisticCompletedAt,
              }
            : it
        )
      );

      try {
        return await updateResponsibility(item.id, { status: nextStatus });
      } catch (err) {
        // Rollback on failure
        setItems((prev) =>
          prev.map((it) => (it.id === item.id ? item : it))
        );
        throw err;
      }
    },
    [updateResponsibility]
  );

  const deleteResponsibility = useCallback(async (id: string): Promise<void> => {
    setSaving(true);
    let snapshot: ResponsibilityItem[] = [];
    setItems((prev) => {
      snapshot = prev;
      return prev.filter((it) => it.id !== id);
    });
    try {
      const res = await fetch(`/api/responsibilities/${id}`, {
        method: "DELETE",
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(
          payload.error || "No se pudo eliminar la responsabilidad."
        );
      }
      notifyResponsibilitiesUpdated();
    } catch (err) {
      setItems(snapshot);
      throw err;
    } finally {
      setSaving(false);
    }
  }, []);

  return {
    items: enabled ? items : [],
    loading: enabled ? !loaded : false,
    error: enabled ? error : null,
    saving,
    refresh,
    createResponsibility,
    updateResponsibility,
    toggleComplete,
    deleteResponsibility,
  };
}
