"use client";

import { useMemo } from "react";
import { addWeeks, format, subWeeks } from "date-fns";
import { es } from "date-fns/locale";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import { todayISO } from "@/lib/plan-calendar";
import { CALENDAR_CATEGORY_META, type CalendarEvent } from "../types";
import {
  buildWeekDays,
  formatEventTimeRange,
  toLocalDateKey,
} from "../utils/calendar-math";

interface WeekGridViewProps {
  weekAnchor: Date;
  selectedDate: string;
  eventsByDay: Map<string, CalendarEvent[]>;
  onChangeWeek: (next: Date) => void;
  onSelectDate: (ymd: string) => void;
  onCreateForDate: (ymd: string) => void;
  onEditEvent: (ev: CalendarEvent) => void;
}

export function WeekGridView({
  weekAnchor,
  selectedDate,
  eventsByDay,
  onChangeWeek,
  onSelectDate,
  onCreateForDate,
  onEditEvent,
}: WeekGridViewProps) {
  const today = todayISO();
  const days = useMemo(() => buildWeekDays(weekAnchor), [weekAnchor]);
  const rangeLabel =
    days.length === 7
      ? `${format(days[0]!, "d MMM", { locale: es })} – ${format(days[6]!, "d MMM yyyy", { locale: es })}`
      : "";

  return (
    <GlassCard className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-primary-bright">
            Vista semanal
          </p>
          <h2 className="text-base font-semibold capitalize text-ink">{rangeLabel}</h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              onChangeWeek(now);
              onSelectDate(today);
            }}
            className="rounded-lg border border-line bg-surface-soft/60 px-2.5 py-1 text-xs font-medium text-ink hover:border-primary/60 transition"
          >
            Esta semana
          </button>
          <button
            type="button"
            onClick={() => onChangeWeek(subWeeks(weekAnchor, 1))}
            aria-label="Semana anterior"
            className="rounded-lg border border-line bg-surface-soft/60 p-1.5 text-muted hover:text-ink hover:border-primary/60 transition"
          >
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            onClick={() => onChangeWeek(addWeeks(weekAnchor, 1))}
            aria-label="Semana siguiente"
            className="rounded-lg border border-line bg-surface-soft/60 p-1.5 text-muted hover:text-ink hover:border-primary/60 transition"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-7">
        {days.map((day) => {
          const key = toLocalDateKey(day);
          const isToday = key === today;
          const isSelected = key === selectedDate;
          const dayEvents = eventsByDay.get(key) ?? [];

          return (
            <div
              key={key}
              onClick={() => onSelectDate(key)}
              className={`rounded-2xl border p-2.5 space-y-2 transition min-h-[120px] xl:min-h-[240px] cursor-pointer ${
                isToday
                  ? "border-primary/60 bg-primary/10"
                  : isSelected
                    ? "border-primary/40 bg-surface-soft/65"
                    : "border-line bg-surface-soft/40 hover:border-primary/35"
              }`}
            >
              <div className="flex items-center justify-between gap-1 border-b border-line/60 pb-1.5">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
                    {format(day, "EEE", { locale: es })}
                  </span>
                  <span
                    className={`text-sm font-semibold tabular-nums ${
                      isToday ? "text-primary-bright" : "text-ink"
                    }`}
                  >
                    {day.getDate()}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCreateForDate(key);
                  }}
                  aria-label={`Agregar evento el ${key}`}
                  className="rounded-md p-1 text-subtle hover:text-ink hover:bg-surface-raised transition"
                >
                  <Plus size={12} />
                </button>
              </div>

              {dayEvents.length === 0 ? (
                <p className="text-[11px] text-subtle italic py-2">Libre</p>
              ) : (
                <div className="space-y-1.5">
                  {dayEvents.map((ev) => {
                    const meta = CALENDAR_CATEGORY_META[ev.category];
                    const done = ev.status === "COMPLETED";
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditEvent(ev);
                        }}
                        style={{
                          borderLeftColor: meta.dotColor,
                          borderLeftWidth: "3px",
                        }}
                        className={`w-full text-left rounded-lg border border-line/80 bg-surface-raised/85 px-2 py-1.5 hover:border-primary/50 transition ${
                          done ? "opacity-60" : ""
                        }`}
                      >
                        <p className="font-mono text-[10px] font-semibold tabular-nums text-primary-bright leading-tight">
                          {formatEventTimeRange(ev.starts_at, ev.ends_at, ev.all_day)}
                        </p>
                        <p
                          className={`text-xs font-medium text-ink leading-snug line-clamp-2 mt-0.5 ${
                            done ? "line-through text-muted" : ""
                          }`}
                        >
                          {ev.title}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}
