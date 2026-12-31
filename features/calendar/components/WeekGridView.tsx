"use client";

import { useMemo } from "react";
import { addWeeks, format, subWeeks } from "date-fns";
import { es } from "date-fns/locale";
import { ArrowUpRight, Bell, Check, ChevronLeft, ChevronRight, ExternalLink, Plus } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import { todayISO } from "@/lib/plan-calendar";
import type { FinanceTabId } from "@/features/finance-saas/navigation";
import { CALENDAR_CATEGORY_META, type CalendarEvent } from "../types";
import {
  buildWeekDays,
  formatEventTimeRange,
  normalizeSafeUrl,
  toLocalDateKey,
} from "../utils/calendar-math";
import type { FinanceCalendarItemMeta } from "../utils/finance-calendar-overlay";
import type { ResponsibilityCalendarItemMeta } from "../utils/responsibilities-calendar-overlay";
import { DayAgendaInlineCard } from "./DayAgendaPanel";

interface WeekGridViewProps {
  weekAnchor: Date;
  selectedDate: string;
  highlightedEventId: string | null;
  eventsByDay: Map<string, CalendarEvent[]>;
  financeMetaByEventId?: Record<string, FinanceCalendarItemMeta>;
  responsibilityMetaByEventId?: Record<string, ResponsibilityCalendarItemMeta>;
  onOpenFinanceTarget?: (tab: FinanceTabId) => void;
  onChangeWeek: (next: Date) => void;
  onSelectDate: (ymd: string) => void;
  onCreateForDate: (ymd: string) => void;
  onEditEvent: (ev: CalendarEvent) => void;
  onToggleComplete: (ev: CalendarEvent) => void;
  onSnoozeEvent?: (ev: CalendarEvent, mode: "15m" | "60m" | "tomorrow_9am") => void;
  onAskColibriVoice: () => void;
}

export function WeekGridView({
  weekAnchor,
  selectedDate,
  highlightedEventId,
  eventsByDay,
  financeMetaByEventId,
  responsibilityMetaByEventId,
  onOpenFinanceTarget,
  onChangeWeek,
  onSelectDate,
  onCreateForDate,
  onEditEvent,
  onToggleComplete,
  onSnoozeEvent,
  onAskColibriVoice,
}: WeekGridViewProps) {
  const today = todayISO();
  const days = useMemo(() => buildWeekDays(weekAnchor), [weekAnchor]);
  const rangeLabel =
    days.length === 7
      ? `${format(days[0]!, "d MMM", { locale: es })} – ${format(days[6]!, "d MMM yyyy", { locale: es })}`
      : "";

  const selectedDayEvents = eventsByDay.get(selectedDate) ?? [];

  return (
    <div className="space-y-3">
      <GlassCard className="-mx-2 sm:mx-0 !p-2.5 sm:!p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-primary-bright">
              Vista semanal
            </p>
            <h2 className="text-base sm:text-lg font-semibold capitalize text-ink">
              {rangeLabel}
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                onChangeWeek(now);
                onSelectDate(today);
              }}
              className="rounded-lg border border-line bg-surface-soft/70 px-2.5 py-1 text-xs font-medium text-ink hover:border-primary/60 transition"
            >
              Esta semana
            </button>
            <button
              type="button"
              onClick={() => onChangeWeek(subWeeks(weekAnchor, 1))}
              aria-label="Semana anterior"
              className="rounded-lg border border-line bg-surface-soft/70 p-1.5 text-muted hover:text-ink hover:border-primary/60 transition"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              onClick={() => onChangeWeek(addWeeks(weekAnchor, 1))}
              aria-label="Semana siguiente"
              className="rounded-lg border border-line bg-surface-soft/70 p-1.5 text-muted hover:text-ink hover:border-primary/60 transition"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>

        {/* Mobile / Tablet (< 1024px): Compact 7-Day Selector Strip with Event Count Dots */}
        <div className="grid grid-cols-7 gap-1 lg:hidden">
          {days.map((day) => {
            const key = toLocalDateKey(day);
            const isToday = key === today;
            const isSelected = key === selectedDate;
            const dayEvents = (eventsByDay.get(key) ?? []).filter(
              (e) => e.status !== "CANCELLED"
            );
            const dotColors = [
              ...new Set(
                dayEvents.map((e) => CALENDAR_CATEGORY_META[e.category]?.dotColor ?? "var(--primary)")
              ),
            ].slice(0, 3);

            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectDate(key)}
                className={`flex flex-col items-center gap-1 rounded-xl border py-2 px-1 transition ${
                  isSelected
                    ? "border-primary bg-primary/16"
                    : isToday
                      ? "border-primary/50 bg-primary/8"
                      : "border-line/70 bg-surface-soft/45"
                }`}
              >
                <span className="text-[10px] font-semibold uppercase text-subtle">
                  {format(day, "EEEEE", { locale: es })}
                </span>
                <span
                  className={`text-sm font-semibold tabular-nums ${
                    isToday ? "text-primary-bright" : "text-ink"
                  }`}
                >
                  {day.getDate()}
                </span>
                <div className="flex items-center gap-0.5 min-h-[6px]">
                  {dotColors.map((c, idx) => (
                    <span
                      key={`${key}-wdot-${idx}`}
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        {/* Desktop (>= 1024px): Full-Width 7-Column Weekly Planner */}
        <div className="hidden lg:grid lg:grid-cols-7 gap-2">
          {days.map((day) => {
            const key = toLocalDateKey(day);
            const isToday = key === today;
            const isSelected = key === selectedDate;
            const dayEvents = (eventsByDay.get(key) ?? []).filter(
              (e) => e.status !== "CANCELLED"
            );

            return (
              <div
                key={key}
                onClick={() => onSelectDate(key)}
                className={`group rounded-2xl border p-2.5 space-y-2 transition min-h-[calc(100dvh-285px)] cursor-pointer ${
                  isToday
                    ? "border-primary/65 bg-primary/10"
                    : isSelected
                      ? "border-primary/45 bg-surface-soft/70"
                      : "border-line/80 bg-surface-soft/40 hover:border-primary/35"
                }`}
              >
                <div className="flex items-center justify-between gap-1 border-b border-line/60 pb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
                      {format(day, "EEE", { locale: es })}
                    </span>
                    <span
                      className={`inline-flex items-center justify-center tabular-nums text-xs font-bold ${
                        isToday
                          ? "h-6 min-w-6 rounded-full bg-primary px-1 text-on-primary"
                          : "text-ink"
                      }`}
                    >
                      {day.getDate()}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectDate(key);
                      onCreateForDate(key);
                    }}
                    aria-label={`Agregar evento el ${key}`}
                    className="rounded-md p-1 text-subtle opacity-60 group-hover:opacity-100 hover:text-ink hover:bg-surface-raised transition"
                  >
                    <Plus size={13} />
                  </button>
                </div>

                {dayEvents.length === 0 ? (
                  <p className="text-[11px] text-subtle italic py-3 text-center">Libre</p>
                ) : (
                  <div className="space-y-2">
                    {dayEvents.map((ev) => {
                      const meta = CALENDAR_CATEGORY_META[ev.category];
                      const finMeta = financeMetaByEventId?.[ev.id];
                      const respMeta = responsibilityMetaByEventId?.[ev.id];
                      const done = ev.status === "COMPLETED";
                      const linkUrl = normalizeSafeUrl(ev.location);

                      return (
                        <div
                          key={ev.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (finMeta) {
                              onOpenFinanceTarget?.(finMeta.targetTab);
                            } else {
                              onEditEvent(ev);
                            }
                          }}
                          style={{
                            borderLeftColor: meta.dotColor,
                            borderLeftWidth: "3px",
                            backgroundColor: meta.tintBg,
                          }}
                          className={`rounded-xl border border-line/70 px-2.5 py-2 hover:border-primary/60 transition space-y-1 cursor-pointer ${
                            done ? "opacity-60" : ""
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono text-[10px] font-semibold tabular-nums text-primary-bright">
                              {finMeta?.amountLabel ??
                                formatEventTimeRange(ev.starts_at, ev.ends_at, ev.all_day)}
                            </span>
                            {finMeta ? (
                              <ArrowUpRight size={11} className="text-muted shrink-0" aria-hidden="true" />
                            ) : (
                              <div className="flex items-center gap-1">
                                {ev.reminder_minutes_before !== null && (
                                  <Bell size={10} className="text-subtle" />
                                )}
                                {linkUrl && (
                                  <a
                                    href={linkUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    title="Abrir enlace"
                                    className="text-primary-bright hover:opacity-80"
                                  >
                                    <ExternalLink size={10} />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleComplete(ev);
                                  }}
                                  title={done ? "Marcar pendiente" : "Completar"}
                                  className={`rounded p-0.5 transition ${
                                    done
                                      ? "bg-success-soft text-success"
                                      : "text-subtle hover:text-ink"
                                  }`}
                                >
                                  <Check size={11} strokeWidth={2.5} />
                                </button>
                              </div>
                            )}
                          </div>
                          <p
                            className={`text-xs font-semibold text-ink leading-snug line-clamp-2 ${
                              done ? "line-through text-muted" : ""
                            }`}
                          >
                            {ev.title}
                          </p>
                          <p className="text-[10px] text-muted truncate">
                            {finMeta
                              ? finMeta.kindLabel
                              : respMeta
                                ? `Por hacer · ${meta.label}`
                                : meta.label}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </GlassCard>

      {/* Mobile / Tablet (< 1024px): Selected Day Detailed Agenda Cards */}
      <DayAgendaInlineCard
        selectedDate={selectedDate}
        events={selectedDayEvents}
        highlightedEventId={highlightedEventId}
        financeMetaByEventId={financeMetaByEventId}
        responsibilityMetaByEventId={responsibilityMetaByEventId}
        onOpenFinanceTarget={onOpenFinanceTarget}
        onCreateForDate={onCreateForDate}
        onEditEvent={onEditEvent}
        onToggleComplete={onToggleComplete}
        onSnoozeEvent={onSnoozeEvent}
        onAskColibriVoice={onAskColibriVoice}
      />
    </div>
  );
}
