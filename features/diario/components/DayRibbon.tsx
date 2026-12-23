"use client";

import { Calendar, ChevronLeft, ChevronRight, Flame, Lightbulb, Pin } from "lucide-react";
import type { RibbonDay } from "../utils/journal-helpers";

type Props = {
  days: RibbonDay[];
  selectedDate: string;
  today: string;
  currentStreak: number;
  totalDays: number;
  onSelectDate: (date: string) => void;
  onShiftDay: (delta: number) => void;
};

/** Compact single-band 7-day journal navigation ribbon so writing stays above the fold. */
export function DayRibbon({
  days,
  selectedDate,
  today,
  currentStreak,
  totalDays,
  onSelectDate,
  onShiftDay,
}: Props) {
  const isToday = selectedDate === today;

  return (
    <div className="rounded-2xl border border-line bg-surface-raised/90 px-2.5 py-2 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2 text-xs text-muted">
          <span className="inline-flex items-center gap-1 rounded-full border border-spiritual-line bg-spiritual-soft px-2 py-0.5 text-[11px] font-semibold text-spiritual tabular-nums">
            <Flame size={11} aria-hidden="true" />
            {currentStreak > 0 ? `Racha ${currentStreak} d` : "Empieza tu racha"}
          </span>
          <span className="text-[11px] text-subtle tabular-nums">
            {totalDays} {totalDays === 1 ? "día" : "días"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {!isToday && (
            <button
              type="button"
              onClick={() => onSelectDate(today)}
              className="min-h-8 rounded-lg border border-primary/40 bg-primary/15 px-2.5 text-[11px] font-semibold text-primary-bright hover:bg-primary/25 transition-colors"
            >
              Volver a hoy
            </button>
          )}
          <label className="relative inline-flex items-center gap-1.5 min-h-8 rounded-lg border border-line bg-surface-soft px-2 text-[11px] text-muted hover:text-ink hover:bg-hover transition-colors cursor-pointer">
            <Calendar size={12} aria-hidden="true" />
            <input
              type="date"
              aria-label="Elegir fecha del diario"
              value={selectedDate}
              max={today}
              onChange={(e) => {
                if (e.target.value && e.target.value <= today) {
                  onSelectDate(e.target.value);
                }
              }}
              className="bg-transparent text-[11px] font-mono text-ink outline-none w-[6.6rem] cursor-pointer"
            />
          </label>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onShiftDay(-1)}
          aria-label="Día anterior"
          className="inline-flex items-center justify-center min-h-10 min-w-8 rounded-xl border border-line bg-surface-soft text-muted hover:text-ink hover:bg-hover transition-colors shrink-0"
        >
          <ChevronLeft size={15} aria-hidden="true" />
        </button>

        <div className="grid flex-1 grid-cols-7 gap-1">
          {days.map((d) => {
            const active = d.date === selectedDate;
            return (
              <button
                key={d.date}
                type="button"
                disabled={d.isFuture}
                aria-current={active ? "date" : undefined}
                onClick={() => onSelectDate(d.date)}
                className={`relative flex flex-col items-center justify-center rounded-xl border py-1 px-0.5 min-h-11 transition-colors disabled:opacity-35 ${
                  active
                    ? "border-primary bg-primary text-on-primary shadow-sm"
                    : d.isToday
                      ? "border-primary/45 bg-surface-soft text-ink hover:bg-hover"
                      : "border-line/70 bg-sunken/70 text-muted hover:bg-hover hover:text-ink"
                }`}
              >
                <span
                  className={`text-[9px] uppercase tracking-wider leading-none ${
                    active ? "text-on-primary/85 font-semibold" : "text-subtle"
                  }`}
                >
                  {d.weekdayShort}
                </span>
                <span className="text-xs font-semibold tabular-nums leading-tight mt-0.5">
                  {d.dayNumber}
                </span>
                <span className="flex items-center gap-0.5 h-2" aria-hidden="true">
                  {d.hasEntry && (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        active ? "bg-on-primary" : "bg-primary-bright"
                      }`}
                    />
                  )}
                  {d.hasIdea && (
                    <Lightbulb
                      size={8}
                      className={active ? "text-on-primary" : "text-spiritual"}
                    />
                  )}
                  {d.pinned && !d.hasIdea && (
                    <Pin
                      size={8}
                      className={active ? "text-on-primary" : "text-spiritual"}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={isToday}
          onClick={() => onShiftDay(1)}
          aria-label="Día siguiente"
          className="inline-flex items-center justify-center min-h-10 min-w-8 rounded-xl border border-line bg-surface-soft text-muted hover:text-ink hover:bg-hover transition-colors disabled:opacity-35 shrink-0"
        >
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
