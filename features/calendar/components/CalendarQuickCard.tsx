"use client";

import { useMemo } from "react";
import Link from "next/link";
import { addDays, format } from "date-fns";
import { es } from "date-fns/locale";
import {
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  ExternalLink,
  Mic,
} from "lucide-react";
import { GlassCard, PrimaryButton } from "@/components/ui/Glass";
import { parseLocalDate, todayISO } from "@/lib/plan-calendar";
import { CALENDAR_CATEGORY_META, type CalendarEvent } from "../types";
import {
  formatEventTimeRange,
  normalizeSafeUrl,
  toLocalDateKey,
} from "../utils/calendar-math";
import {
  openColibriAssistant,
  useCalendarEvents,
} from "../hooks/use-calendar-events";

/**
 * Home (`Hoy`) quick-access calendar card:
 * Displays today's agenda and next upcoming meetings with 1-tap voice dictation
 * via Colibrí and live refresh whenever Colibrí creates/moves/cancels an event.
 */
export function CalendarQuickCard() {
  const today = todayISO();

  const range = useMemo(() => {
    const start = parseLocalDate(today);
    start.setHours(0, 0, 0, 0);
    const end = addDays(start, 7);
    end.setHours(23, 59, 59, 999);
    return {
      fromIso: start.toISOString(),
      toIso: end.toISOString(),
    };
  }, [today]);

  const { events, loading, updateEvent } = useCalendarEvents(range);

  const { todayEvents, nextUpcoming } = useMemo(() => {
    const active = events
      .filter((e) => e.status !== "CANCELLED")
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));

    const forToday = active.filter((e) => toLocalDateKey(e.starts_at) === today);
    const futureAfterToday = active.filter(
      (e) => e.status === "CONFIRMED" && toLocalDateKey(e.starts_at) > today
    );

    return {
      todayEvents: forToday,
      nextUpcoming: futureAfterToday.slice(0, 2),
    };
  }, [events, today]);

  const pendingTodayCount = todayEvents.filter((e) => e.status === "CONFIRMED").length;

  const handleToggleDone = async (ev: CalendarEvent) => {
    const nextStatus = ev.status === "COMPLETED" ? "CONFIRMED" : "COMPLETED";
    try {
      await updateEvent(ev.id, { status: nextStatus });
    } catch {
      // Ignore transient UI error on quick toggle
    }
  };

  return (
    <GlassCard className="border-primary/30 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-primary-bright font-semibold flex items-center gap-1.5">
            <CalendarDays size={13} /> Agenda y reuniones
          </p>
          <h2 className="text-base font-semibold text-ink mt-0.5 tabular-nums">
            {loading
              ? "Cargando agenda..."
              : pendingTodayCount === 0
                ? "Sin reuniones pendientes hoy"
                : `${pendingTodayCount} ${pendingTodayCount === 1 ? "compromiso hoy" : "compromisos hoy"}`}
          </h2>
        </div>
        <Link
          href="/calendario"
          className="text-xs text-primary-bright hover:underline shrink-0 inline-flex items-center gap-0.5"
        >
          <span>Abrir</span>
          <ArrowRight size={12} />
        </Link>
      </div>

      {!loading && todayEvents.length > 0 && (
        <div className="space-y-1.5">
          {todayEvents.slice(0, 4).map((ev) => {
            const meta = CALENDAR_CATEGORY_META[ev.category];
            const done = ev.status === "COMPLETED";
            const linkUrl = normalizeSafeUrl(ev.location);
            return (
              <div
                key={ev.id}
                style={{ borderLeftColor: meta.dotColor, borderLeftWidth: "3px" }}
                className={`rounded-xl border border-line bg-surface-soft/55 px-3 py-2 flex items-center justify-between gap-2 ${
                  done ? "opacity-65" : ""
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-primary-bright">
                      {formatEventTimeRange(ev.starts_at, ev.ends_at, ev.all_day)}
                    </span>
                    <span className="text-[10px] text-subtle">· {meta.shortLabel}</span>
                    {ev.reminder_minutes_before !== null && (
                      <Bell size={10} className="text-subtle" />
                    )}
                  </div>
                  <p
                    className={`text-xs font-medium text-ink truncate mt-0.5 ${
                      done ? "line-through text-muted" : ""
                    }`}
                  >
                    {ev.title}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {linkUrl && (
                    <a
                      href={linkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Abrir enlace"
                      className="rounded-lg border border-line bg-surface-raised p-1.5 text-primary-bright hover:border-primary/50 transition"
                    >
                      <ExternalLink size={12} />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleToggleDone(ev)}
                    title={done ? "Marcar pendiente" : "Marcar completado"}
                    className={`rounded-lg border p-1.5 transition ${
                      done
                        ? "border-emerald-500/50 bg-emerald-500/20 text-primary-bright"
                        : "border-line bg-surface-raised text-muted hover:text-ink"
                    }`}
                  >
                    <Check size={12} strokeWidth={2.5} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!loading && todayEvents.length === 0 && nextUpcoming.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
            Próximo en tu semana
          </p>
          {nextUpcoming.map((ev) => {
            const meta = CALENDAR_CATEGORY_META[ev.category];
            const dayLabel = format(new Date(ev.starts_at), "EEE d MMM", { locale: es });
            return (
              <Link
                key={ev.id}
                href={`/calendario?date=${toLocalDateKey(ev.starts_at)}&event=${ev.id}`}
                style={{ borderLeftColor: meta.dotColor, borderLeftWidth: "3px" }}
                className="block rounded-xl border border-line bg-surface-soft/45 px-3 py-2 hover:border-primary/45 transition"
              >
                <p className="text-[11px] text-subtle capitalize">
                  {dayLabel} ·{" "}
                  <span className="font-mono text-primary-bright font-semibold">
                    {formatEventTimeRange(ev.starts_at, ev.ends_at, ev.all_day)}
                  </span>{" "}
                  · {meta.shortLabel}
                </p>
                <p className="text-xs font-medium text-ink truncate mt-0.5">{ev.title}</p>
              </Link>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <PrimaryButton
          onClick={() => openColibriAssistant({ voice: true })}
          className="flex-1 sm:flex-none !py-2 !px-3.5 text-xs inline-flex items-center justify-center gap-1.5"
        >
          <Mic size={13} />
          <span>Agendar con Colibrí</span>
        </PrimaryButton>
        <Link
          href="/calendario"
          className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-medium text-ink hover:border-primary/50 transition"
        >
          <span>Ver calendario</span>
        </Link>
      </div>
    </GlassCard>
  );
}
