"use client";

import { useMemo } from "react";
import { addMonths, format, isSameMonth, subMonths } from "date-fns";
import { es } from "date-fns/locale";
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MapPin,
  Mic,
  Pencil,
  Plus,
  Sparkles,
} from "lucide-react";
import { GlassCard, PrimaryButton } from "@/components/ui/Glass";
import { formatDisplayDate, parseLocalDate, todayISO } from "@/lib/plan-calendar";
import {
  CALENDAR_CATEGORY_META,
  formatReminderLabel,
  type CalendarEvent,
} from "../types";
import {
  buildMonthGridDays,
  formatEventTimeRange,
  normalizeSafeUrl,
  toLocalDateKey,
} from "../utils/calendar-math";

const WEEKDAY_HEADERS = ["L", "M", "X", "J", "V", "S", "D"] as const;

interface MonthAgendaViewProps {
  monthAnchor: Date;
  selectedDate: string;
  highlightedEventId: string | null;
  eventsByDay: Map<string, CalendarEvent[]>;
  onChangeMonth: (next: Date) => void;
  onSelectDate: (ymd: string) => void;
  onCreateForDate: (ymd: string) => void;
  onEditEvent: (ev: CalendarEvent) => void;
  onToggleComplete: (ev: CalendarEvent) => void;
  onAskColibriVoice: () => void;
}

export function MonthAgendaView({
  monthAnchor,
  selectedDate,
  highlightedEventId,
  eventsByDay,
  onChangeMonth,
  onSelectDate,
  onCreateForDate,
  onEditEvent,
  onToggleComplete,
  onAskColibriVoice,
}: MonthAgendaViewProps) {
  const today = todayISO();
  const gridDays = useMemo(() => buildMonthGridDays(monthAnchor), [monthAnchor]);
  const selectedEvents = eventsByDay.get(selectedDate) ?? [];

  const monthTitle = format(monthAnchor, "MMMM yyyy", { locale: es });

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.08fr_1fr] items-start">
      {/* Left: Interactive Month Grid */}
      <GlassCard className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold capitalize text-ink">{monthTitle}</h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                onChangeMonth(now);
                onSelectDate(today);
              }}
              className="rounded-lg border border-line bg-surface-soft/60 px-2.5 py-1 text-xs font-medium text-ink hover:border-primary/60 transition"
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => onChangeMonth(subMonths(monthAnchor, 1))}
              aria-label="Mes anterior"
              className="rounded-lg border border-line bg-surface-soft/60 p-1.5 text-muted hover:text-ink hover:border-primary/60 transition"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              onClick={() => onChangeMonth(addMonths(monthAnchor, 1))}
              aria-label="Mes siguiente"
              className="rounded-lg border border-line bg-surface-soft/60 p-1.5 text-muted hover:text-ink hover:border-primary/60 transition"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAY_HEADERS.map((label) => (
            <div
              key={label}
              className="py-1 text-[11px] font-semibold uppercase tracking-wider text-subtle"
            >
              {label}
            </div>
          ))}
        </div>

        {/* Day Cells */}
        <div className="grid grid-cols-7 gap-1">
          {gridDays.map((day) => {
            const key = toLocalDateKey(day);
            const inMonth = isSameMonth(day, monthAnchor);
            const isToday = key === today;
            const isSelected = key === selectedDate;
            const dayEvents = eventsByDay.get(key) ?? [];
            const activeCount = dayEvents.filter((e) => e.status !== "CANCELLED").length;
            const uniqueDotColors = [
              ...new Set(
                dayEvents
                  .filter((e) => e.status !== "CANCELLED")
                  .map((e) => CALENDAR_CATEGORY_META[e.category]?.dotColor ?? "#22c55e")
              ),
            ].slice(0, 4);

            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectDate(key)}
                className={`relative flex flex-col items-center justify-between rounded-xl border p-1.5 min-h-[54px] sm:min-h-[62px] transition text-center ${
                  isSelected
                    ? "border-primary bg-primary/16 shadow-xs"
                    : isToday
                      ? "border-primary/50 bg-surface-soft/75"
                      : "border-transparent hover:border-line hover:bg-surface-soft/45"
                } ${inMonth ? "text-ink" : "text-subtle opacity-45"}`}
              >
                <span
                  className={`text-xs sm:text-sm font-medium tabular-nums leading-none mt-0.5 ${
                    isToday ? "font-bold text-primary-bright" : ""
                  }`}
                >
                  {day.getDate()}
                </span>

                <div className="flex items-center justify-center gap-0.5 mt-1 min-h-[10px]">
                  {uniqueDotColors.map((color, idx) => (
                    <span
                      key={`${key}-dot-${idx}`}
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                  ))}
                  {activeCount > 4 && (
                    <span className="text-[9px] font-mono text-subtle leading-none">+</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </GlassCard>

      {/* Right: Selected Day Agenda */}
      <GlassCard className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-primary-bright">
              {selectedDate === today ? "Agenda de hoy" : "Agenda del día"}
            </p>
            <h3 className="text-base font-semibold capitalize text-ink mt-0.5">
              {formatDisplayDate(selectedDate)}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onCreateForDate(selectedDate)}
            className="inline-flex items-center gap-1 rounded-xl border border-primary/45 bg-primary/14 px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-primary/22 transition shrink-0"
          >
            <Plus size={13} />
            <span>Agregar</span>
          </button>
        </div>

        {selectedEvents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface-soft/35 p-5 text-center space-y-3">
            <p className="text-sm text-muted">
              No tienes eventos registrados para el{" "}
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
            {selectedEvents.map((ev) => {
              const meta = CALENDAR_CATEGORY_META[ev.category];
              const isDone = ev.status === "COMPLETED";
              const linkUrl = normalizeSafeUrl(ev.location);
              const isHighlighted = highlightedEventId === ev.id;

              return (
                <article
                  key={ev.id}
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
                          {meta.label}
                        </span>
                        {ev.source === "AGENT" && (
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

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleComplete(ev)}
                        title={isDone ? "Marcar pendiente" : "Marcar completado"}
                        className={`rounded-lg border p-1.5 transition ${
                          isDone
                            ? "border-emerald-500/50 bg-emerald-500/20 text-primary-bright"
                            : "border-line bg-surface-raised text-muted hover:text-ink hover:border-primary/50"
                        }`}
                      >
                        <Check size={13} strokeWidth={2.5} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditEvent(ev)}
                        title="Editar evento"
                        className="rounded-lg border border-line bg-surface-raised p-1.5 text-muted hover:text-ink hover:border-primary/50 transition"
                      >
                        <Pencil size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Metadata row: reminder + location/link */}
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
                            className="inline-flex items-center gap-1 text-primary-bright hover:underline truncate max-w-[220px]"
                          >
                            <span className="truncate">Abrir enlace de reunión</span>
                            <ExternalLink size={10} className="shrink-0" />
                          </a>
                        ) : (
                          <span className="truncate max-w-[220px]">{ev.location}</span>
                        )}
                      </span>
                    )}
                  </div>

                  {ev.notes && (
                    <p className="text-xs text-muted leading-relaxed whitespace-pre-line border-t border-line/60 pt-1.5">
                      {ev.notes}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
