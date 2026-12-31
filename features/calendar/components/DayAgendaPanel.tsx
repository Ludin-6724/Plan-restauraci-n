"use client";

import { useEffect, useRef } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  AlarmClockPlus,
  ArrowUpRight,
  Bell,
  Check,
  CheckSquare,
  ExternalLink,
  MapPin,
  Mic,
  Pencil,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { GlassCard, PrimaryButton } from "@/components/ui/Glass";
import { formatDisplayDate, parseLocalDate, todayISO } from "@/lib/plan-calendar";
import type { FinanceTabId } from "@/features/finance-saas/navigation";
import {
  CALENDAR_CATEGORY_META,
  formatReminderLabel,
  type CalendarEvent,
} from "../types";
import {
  formatEventTimeRange,
  normalizeSafeUrl,
} from "../utils/calendar-math";
import type { FinanceCalendarItemMeta } from "../utils/finance-calendar-overlay";
import type { ResponsibilityCalendarItemMeta } from "../utils/responsibilities-calendar-overlay";

interface DayAgendaContentProps {
  selectedDate: string;
  events: CalendarEvent[];
  highlightedEventId: string | null;
  financeMetaByEventId?: Record<string, FinanceCalendarItemMeta>;
  responsibilityMetaByEventId?: Record<string, ResponsibilityCalendarItemMeta>;
  onOpenFinanceTarget?: (tab: FinanceTabId) => void;
  onCreateForDate: (ymd: string) => void;
  onEditEvent: (ev: CalendarEvent) => void;
  onToggleComplete: (ev: CalendarEvent) => void;
  onSnoozeEvent?: (ev: CalendarEvent, mode: "15m" | "60m" | "tomorrow_9am") => void;
  onAskColibriVoice: () => void;
  onCloseDrawer?: () => void;
}

export function DayAgendaContent({
  selectedDate,
  events,
  highlightedEventId,
  financeMetaByEventId,
  responsibilityMetaByEventId,
  onOpenFinanceTarget,
  onCreateForDate,
  onEditEvent,
  onToggleComplete,
  onSnoozeEvent,
  onAskColibriVoice,
  onCloseDrawer,
}: DayAgendaContentProps) {
  const today = todayISO();
  const containerRef = useRef<HTMLDivElement>(null);
  const lastScrolledIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!highlightedEventId || lastScrolledIdRef.current === highlightedEventId) return;
    if (!events.some((ev) => ev.id === highlightedEventId)) return;

    const root = containerRef.current;
    if (!root) return;
    const escapedId =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(highlightedEventId)
        : highlightedEventId.replace(/["\\]/g, "\\$&");
    const target = root.querySelector<HTMLElement>(
      `[data-calendar-event-id="${escapedId}"]`
    );
    if (!target) return;

    lastScrolledIdRef.current = highlightedEventId;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [events, highlightedEventId]);

  return (
    <div ref={containerRef} className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-primary-bright">
              {selectedDate === today ? "Agenda de hoy" : "Agenda del día"}
            </p>
            {events.length > 0 && (
              <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-mono tabular-nums text-subtle">
                {events.length}
              </span>
            )}
          </div>
          <h3 className="text-base font-semibold text-ink mt-0.5 truncate">
            {(() => {
              const label = formatDisplayDate(selectedDate);
              return label ? label.charAt(0).toUpperCase() + label.slice(1) : "";
            })()}
          </h3>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onCreateForDate(selectedDate)}
            className="inline-flex items-center gap-1 rounded-xl border border-primary/45 bg-primary/14 px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-primary/22 transition"
          >
            <Plus size={13} />
            <span>Agregar</span>
          </button>
          {onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label="Cerrar panel del día"
              className="rounded-lg border border-line bg-surface-soft/70 p-1.5 text-subtle hover:text-ink transition"
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      {events.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface-soft/35 p-5 text-center space-y-3">
          <p className="text-sm text-muted">
            Sin actividades para el{" "}
            <span className="text-ink font-medium">
              {format(parseLocalDate(selectedDate), "d 'de' MMMM", { locale: es })}
            </span>
            .
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <PrimaryButton
              onClick={onAskColibriVoice}
              className="!py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
            >
              <Mic size={13} />
              <span>Dictar a Colibrí</span>
            </PrimaryButton>
            <button
              type="button"
              onClick={() => onCreateForDate(selectedDate)}
              className="rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-medium text-ink hover:border-primary/50 transition"
            >
              + Crear manual
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {events.map((ev) => {
            const meta = CALENDAR_CATEGORY_META[ev.category];
            const finMeta = financeMetaByEventId?.[ev.id];
            const respMeta = responsibilityMetaByEventId?.[ev.id];
            const isDone = ev.status === "COMPLETED";
            const linkUrl = normalizeSafeUrl(ev.location);
            const isHighlighted = highlightedEventId === ev.id;

            return (
              <article
                key={ev.id}
                data-calendar-event-id={ev.id}
                style={{ borderLeftColor: meta.dotColor, borderLeftWidth: "3px" }}
                className={`rounded-xl border p-3 transition space-y-2 ${
                  isHighlighted
                    ? "border-primary bg-primary/14 ring-1 ring-primary/50"
                    : "border-line bg-surface-soft/55 hover:border-primary/45"
                } ${isDone ? "opacity-70" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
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
                      {respMeta && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/14 px-2 py-0.5 text-[10px] font-semibold text-primary-bright">
                          <CheckSquare size={9} aria-hidden="true" />
                          {respMeta.sourceJournalDate ? "Del diario · Por hacer" : "Por hacer"}
                        </span>
                      )}
                      {!finMeta && !respMeta && ev.source === "AGENT" && (
                        <span
                          title="Creado por Colibrí"
                          className="inline-flex items-center gap-0.5 rounded-full border border-line bg-surface-raised px-1.5 py-0.5 text-[10px] text-subtle"
                        >
                          <Sparkles size={9} />
                          Colibrí
                        </span>
                      )}
                    </div>

                    <h4
                      className={`text-sm font-semibold text-ink leading-snug ${
                        isDone ? "line-through text-muted" : ""
                      }`}
                    >
                      {ev.title}
                    </h4>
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
                        title={isDone ? "Marcar pendiente" : "Marcar completado"}
                        className={`rounded-lg border p-1.5 transition cursor-pointer ${
                          isDone
                            ? "border-success-line bg-success-soft text-success"
                            : "border-line bg-surface-raised text-muted hover:text-ink hover:border-primary/50"
                        }`}
                      >
                        <Check size={13} strokeWidth={2.5} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditEvent(ev)}
                        title="Editar evento"
                        className="rounded-lg border border-line bg-surface-raised p-1.5 text-muted hover:text-ink hover:border-primary/50 transition cursor-pointer"
                      >
                        <Pencil size={13} />
                      </button>
                    </div>
                  )}
                </div>

                {(ev.reminder_minutes_before !== null || ev.location) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                    {ev.reminder_minutes_before !== null && (
                      <span className="inline-flex items-center gap-1">
                        <Bell size={11} className="text-primary-bright shrink-0" />
                        <span>
                          {formatReminderLabel(ev.reminder_minutes_before)}
                          {ev.reminder_status === "SENT" ? " · enviado" : ""}
                        </span>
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
                            className="inline-flex items-center gap-1 text-primary-bright hover:underline truncate max-w-[230px]"
                          >
                            <span className="truncate">Abrir enlace de reunión</span>
                            <ExternalLink size={10} className="shrink-0" />
                          </a>
                        ) : (
                          <span className="truncate max-w-[230px]">{ev.location}</span>
                        )}
                      </span>
                    )}
                  </div>
                )}

                {ev.notes && (
                  <p className="text-xs text-muted leading-relaxed whitespace-pre-line border-t border-line/60 pt-1.5">
                    {ev.notes}
                  </p>
                )}

                {!finMeta && !isDone && !ev.all_day && onSnoozeEvent && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-line/50">
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-subtle">
                      <AlarmClockPlus size={11} className="text-primary-bright" />
                      Posponer:
                    </span>
                    {(
                      [
                        { mode: "15m", label: "+15 min" },
                        { mode: "60m", label: "+1 h" },
                        { mode: "tomorrow_9am", label: "Mañana 9:00" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => onSnoozeEvent(ev, opt.mode)}
                        className="rounded-full border border-line bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-muted hover:border-primary/50 hover:text-ink transition"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface DayAgendaDrawerProps extends Omit<DayAgendaContentProps, "onCloseDrawer"> {
  open: boolean;
  onClose: () => void;
}

/**
 * Desktop slide-over drawer opened on demand when clicking a day cell or "+N más",
 * keeping the calendar grid at 100% viewport width by default.
 */
export function DayAgendaDrawer({
  open,
  onClose,
  ...props
}: DayAgendaDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="hidden lg:flex fixed inset-0 z-50 justify-end bg-scrim backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Detalle del día"
        onClick={(e) => e.stopPropagation()}
        className="h-dvh w-[410px] max-w-[92vw] overflow-y-auto border-l border-line bg-surface-raised/98 shadow-2xl p-5"
      >
        <DayAgendaContent {...props} onCloseDrawer={onClose} />
      </aside>
    </div>
  );
}

/**
 * Mobile / tablet inline day agenda stacked cleanly directly below the month grid.
 */
export function DayAgendaInlineCard(props: Omit<DayAgendaContentProps, "onCloseDrawer">) {
  return (
    <GlassCard className="lg:hidden">
      <DayAgendaContent {...props} />
    </GlassCard>
  );
}
