"use client";

import { useMemo } from "react";
import { addDays, format } from "date-fns";
import { es } from "date-fns/locale";
import { ArrowUpRight, Bell, Check, CheckSquare, ExternalLink, MapPin, Mic, Pencil } from "lucide-react";
import { GlassCard, PrimaryButton } from "@/components/ui/Glass";
import { parseLocalDate, todayISO } from "@/lib/plan-calendar";
import type { FinanceTabId } from "@/features/finance-saas/navigation";
import {
  CALENDAR_CATEGORY_META,
  formatReminderLabel,
  type CalendarEvent,
} from "../types";
import {
  formatEventTimeRange,
  normalizeSafeUrl,
  toLocalDateKey,
} from "../utils/calendar-math";
import type { FinanceCalendarItemMeta } from "../utils/finance-calendar-overlay";
import type { ResponsibilityCalendarItemMeta } from "../utils/responsibilities-calendar-overlay";

interface UpcomingListViewProps {
  events: CalendarEvent[];
  financeMetaByEventId?: Record<string, FinanceCalendarItemMeta>;
  responsibilityMetaByEventId?: Record<string, ResponsibilityCalendarItemMeta>;
  onOpenFinanceTarget?: (tab: FinanceTabId) => void;
  onEditEvent: (ev: CalendarEvent) => void;
  onToggleComplete: (ev: CalendarEvent) => void;
  onAskColibriVoice: () => void;
}

type BucketId = "hoy" | "manana" | "semana" | "proximos";

const BUCKET_META: Array<{ id: BucketId; label: string }> = [
  { id: "hoy", label: "Hoy" },
  { id: "manana", label: "Mañana" },
  { id: "semana", label: "Próximos 7 días" },
  { id: "proximos", label: "Más adelante" },
];

export function UpcomingListView({
  events,
  financeMetaByEventId,
  responsibilityMetaByEventId,
  onOpenFinanceTarget,
  onEditEvent,
  onToggleComplete,
  onAskColibriVoice,
}: UpcomingListViewProps) {
  const today = todayISO();
  const tomorrow = toLocalDateKey(addDays(parseLocalDate(today), 1));
  const nextWeek = toLocalDateKey(addDays(parseLocalDate(today), 7));

  const grouped = useMemo(() => {
    const buckets: Record<BucketId, CalendarEvent[]> = {
      hoy: [],
      manana: [],
      semana: [],
      proximos: [],
    };

    const upcoming = events
      .filter((ev) => {
        if (ev.status === "CANCELLED") return false;
        const dayKey = toLocalDateKey(ev.starts_at);
        return dayKey >= today;
      })
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));

    for (const ev of upcoming) {
      const dayKey = toLocalDateKey(ev.starts_at);
      if (dayKey === today) buckets.hoy.push(ev);
      else if (dayKey === tomorrow) buckets.manana.push(ev);
      else if (dayKey <= nextWeek) buckets.semana.push(ev);
      else buckets.proximos.push(ev);
    }
    return buckets;
  }, [events, today, tomorrow, nextWeek]);

  const totalCount =
    grouped.hoy.length +
    grouped.manana.length +
    grouped.semana.length +
    grouped.proximos.length;

  if (totalCount === 0) {
    return (
      <GlassCard className="p-6 text-center space-y-3">
        <p className="text-sm text-muted">
          Tu horizonte próximo está libre. Dile a Colibrí qué reunión o compromiso quieres agendar.
        </p>
        <div className="flex justify-center">
          <PrimaryButton
            onClick={onAskColibriVoice}
            className="!py-2 !px-4 text-xs inline-flex items-center gap-1.5"
          >
            <Mic size={13} />
            <span>Dictar a Colibrí</span>
          </PrimaryButton>
        </div>
      </GlassCard>
    );
  }

  return (
    <div className="space-y-4">
      {BUCKET_META.map((bucket) => {
        const list = grouped[bucket.id];
        if (list.length === 0) return null;

        return (
          <GlassCard key={bucket.id} className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                {bucket.label}
              </h2>
              <span className="text-[11px] font-mono text-subtle tabular-nums">
                {list.length} {list.length === 1 ? "evento" : "eventos"}
              </span>
            </div>

            <div className="space-y-2">
              {list.map((ev) => {
                const meta = CALENDAR_CATEGORY_META[ev.category];
                const finMeta = financeMetaByEventId?.[ev.id];
                const respMeta = responsibilityMetaByEventId?.[ev.id];
                const done = ev.status === "COMPLETED";
                const linkUrl = normalizeSafeUrl(ev.location);
                const dayLabel = format(new Date(ev.starts_at), "EEE d MMM", { locale: es });

                return (
                  <article
                    key={ev.id}
                    style={{ borderLeftColor: meta.dotColor, borderLeftWidth: "3px" }}
                    className={`rounded-xl border border-line bg-surface-soft/55 p-3 flex items-start justify-between gap-3 hover:border-primary/45 transition ${
                      done ? "opacity-65" : ""
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-medium capitalize text-subtle">
                          {dayLabel}
                        </span>
                        <span className="text-subtle">·</span>
                        <span className="font-mono text-xs font-semibold tabular-nums text-primary-bright">
                          {formatEventTimeRange(ev.starts_at, ev.ends_at, ev.all_day)}
                        </span>
                        <span
                          style={{
                            borderColor: meta.accentBorder,
                            backgroundColor: meta.tintBg,
                          }}
                          className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium text-ink"
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: meta.dotColor }}
                          />
                          {finMeta ? finMeta.kindLabel : meta.label}
                        </span>
                        {respMeta && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/14 px-2 py-0.5 text-[10px] font-semibold text-primary-bright">
                            <CheckSquare size={9} aria-hidden="true" />
                            Por hacer
                          </span>
                        )}
                        {finMeta?.amountLabel && (
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                              finMeta.isIncome
                                ? "border-success-line bg-success-soft text-success"
                                : "border-line bg-surface-raised text-ink"
                            }`}
                          >
                            {finMeta.amountLabel}
                          </span>
                        )}
                      </div>

                      <h3
                        className={`text-sm font-semibold text-ink ${
                          done ? "line-through text-muted" : ""
                        }`}
                      >
                        {ev.title}
                      </h3>

                      {finMeta && ev.notes && (
                        <p className="text-[11px] text-muted">{ev.notes}</p>
                      )}

                      {(ev.reminder_minutes_before !== null || ev.location) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                          {ev.reminder_minutes_before !== null && (
                            <span className="inline-flex items-center gap-1">
                              <Bell size={11} className="text-primary-bright" />
                              {formatReminderLabel(ev.reminder_minutes_before)}
                            </span>
                          )}
                          {ev.location && (
                            <span className="inline-flex items-center gap-1 min-w-0">
                              <MapPin size={11} className="text-subtle shrink-0" />
                              {linkUrl ? (
                                <a
                                  href={linkUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-primary-bright hover:underline"
                                >
                                  Abrir enlace <ExternalLink size={10} />
                                </a>
                              ) : (
                                <span className="truncate max-w-[200px]">{ev.location}</span>
                              )}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {finMeta ? (
                      onOpenFinanceTarget && (
                        <button
                          type="button"
                          onClick={() => onOpenFinanceTarget(finMeta.targetTab)}
                          className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-line-strong bg-surface-raised px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-primary hover:bg-hover transition cursor-pointer"
                        >
                          <span>{finMeta.actionLabel}</span>
                          <ArrowUpRight size={12} aria-hidden="true" />
                        </button>
                      )
                    ) : (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleComplete(ev)}
                          title={done ? "Marcar pendiente" : "Completar"}
                          className={`rounded-lg border p-1.5 transition cursor-pointer ${
                            done
                              ? "border-success-line bg-success-soft text-success"
                              : "border-line bg-surface-raised text-muted hover:text-ink"
                          }`}
                        >
                          <Check size={13} strokeWidth={2.5} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditEvent(ev)}
                          title="Editar"
                          className="rounded-lg border border-line bg-surface-raised p-1.5 text-muted hover:text-ink transition cursor-pointer"
                        >
                          <Pencil size={13} />
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </GlassCard>
        );
      })}
    </div>
  );
}
