"use client";

import { useMemo, useState } from "react";
import { addMonths, format, isSameMonth, subMonths } from "date-fns";
import { es } from "date-fns/locale";
import { CheckSquare, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import { todayISO } from "@/lib/plan-calendar";
import type { FinanceTabId } from "@/features/finance-saas/navigation";
import { CALENDAR_CATEGORY_META, type CalendarEvent } from "../types";
import {
  buildMonthGridDays,
  toLocalDateKey,
} from "../utils/calendar-math";
import type { FinanceCalendarItemMeta } from "../utils/finance-calendar-overlay";
import type { ResponsibilityCalendarItemMeta } from "../utils/responsibilities-calendar-overlay";
import { DayAgendaDrawer, DayAgendaInlineCard } from "./DayAgendaPanel";

const WEEKDAY_LABELS = [
  { short: "L", full: "Lun" },
  { short: "M", full: "Mar" },
  { short: "X", full: "Mié" },
  { short: "J", full: "Jue" },
  { short: "V", full: "Vie" },
  { short: "S", full: "Sáb" },
  { short: "D", full: "Dom" },
] as const;

interface MonthAgendaViewProps {
  monthAnchor: Date;
  selectedDate: string;
  highlightedEventId: string | null;
  eventsByDay: Map<string, CalendarEvent[]>;
  financeMetaByEventId?: Record<string, FinanceCalendarItemMeta>;
  responsibilityMetaByEventId?: Record<string, ResponsibilityCalendarItemMeta>;
  onOpenFinanceTarget?: (tab: FinanceTabId) => void;
  onChangeMonth: (next: Date) => void;
  onSelectDate: (ymd: string) => void;
  onCreateForDate: (ymd: string) => void;
  onEditEvent: (ev: CalendarEvent) => void;
  onToggleComplete: (ev: CalendarEvent) => void;
  onSnoozeEvent?: (ev: CalendarEvent, mode: "15m" | "60m" | "tomorrow_9am") => void;
  onAskColibriVoice: () => void;
}

function compactStartTime(ev: CalendarEvent): string {
  if (ev.all_day) return "";
  const d = new Date(ev.starts_at);
  if (Number.isNaN(d.getTime())) return "";
  return format(d, "HH:mm");
}

export function MonthAgendaView({
  monthAnchor,
  selectedDate,
  highlightedEventId,
  eventsByDay,
  financeMetaByEventId,
  responsibilityMetaByEventId,
  onOpenFinanceTarget,
  onChangeMonth,
  onSelectDate,
  onCreateForDate,
  onEditEvent,
  onToggleComplete,
  onSnoozeEvent,
  onAskColibriVoice,
}: MonthAgendaViewProps) {
  const today = todayISO();
  const [drawerState, setDrawerState] = useState<{
    forEventId: string | null;
    open: boolean;
  }>(() => ({
    forEventId: highlightedEventId,
    open: Boolean(highlightedEventId),
  }));
  const desktopDrawerOpen =
    drawerState.forEventId === highlightedEventId
      ? drawerState.open
      : Boolean(highlightedEventId);
  const setDesktopDrawerOpen = (next: boolean) =>
    setDrawerState({ forEventId: highlightedEventId, open: next });

  const gridDays = useMemo(() => buildMonthGridDays(monthAnchor), [monthAnchor]);
  const selectedEvents = eventsByDay.get(selectedDate) ?? [];

  const monthEventCount = useMemo(() => {
    const ids = new Set<string>();
    for (const day of gridDays) {
      if (!isSameMonth(day, monthAnchor)) continue;
      const list = eventsByDay.get(toLocalDateKey(day)) ?? [];
      for (const ev of list) {
        if (ev.status !== "CANCELLED") ids.add(ev.id);
      }
    }
    return ids.size;
  }, [gridDays, monthAnchor, eventsByDay]);

  const monthTitle = format(monthAnchor, "MMMM yyyy", { locale: es });
  const totalWeeks = Math.max(5, Math.ceil(gridDays.length / 7));

  const handleDayClick = (key: string) => {
    onSelectDate(key);
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      setDesktopDrawerOpen(true);
    }
  };

  return (
    <div className="space-y-3">
      {/* Full-Width Month Grid Container (edge-to-edge friendly on mobile, 100% canvas on desktop) */}
      <GlassCard className="-mx-2 sm:mx-0 !p-2 sm:!p-3.5 space-y-2.5">
        {/* Month Navigation Header */}
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h2 className="text-base sm:text-lg font-semibold capitalize text-ink truncate">
              {monthTitle}
            </h2>
            <span className="hidden sm:inline-flex items-center rounded-full border border-line bg-surface-soft/70 px-2 py-0.5 text-[11px] font-mono tabular-nums text-subtle">
              {monthEventCount} {monthEventCount === 1 ? "actividad" : "actividades"}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                onChangeMonth(now);
                onSelectDate(today);
              }}
              className="inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border border-line bg-surface-soft/70 px-3 py-1 text-xs font-medium text-ink hover:border-primary/60 transition cursor-pointer"
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => onChangeMonth(subMonths(monthAnchor, 1))}
              aria-label="Mes anterior"
              className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg border border-line bg-surface-soft/70 text-muted hover:text-ink hover:border-primary/60 transition cursor-pointer"
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onChangeMonth(addMonths(monthAnchor, 1))}
              aria-label="Mes siguiente"
              className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg border border-line bg-surface-soft/70 text-muted hover:text-ink hover:border-primary/60 transition cursor-pointer"
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Architectural Hairline 7-Column Grid */}
        <div className="overflow-hidden rounded-xl border border-line/75 bg-line/40">
          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-px border-b border-line/75 bg-line/40">
            {WEEKDAY_LABELS.map((day) => (
              <div
                key={day.full}
                className="bg-surface-raised/95 py-1.5 sm:py-2 text-center text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-subtle"
              >
                <span className="sm:hidden">{day.short}</span>
                <span className="hidden sm:inline">{day.full}</span>
              </div>
            ))}
          </div>

          {/* Month Day Cells */}
          <div className="grid grid-cols-7 gap-px bg-line/40">
            {gridDays.map((day) => {
              const key = toLocalDateKey(day);
              const inMonth = isSameMonth(day, monthAnchor);
              const isToday = key === today;
              const isSelected = key === selectedDate;
              const dayEvents = (eventsByDay.get(key) ?? []).filter(
                (e) => e.status !== "CANCELLED"
              );
              const previewChips = dayEvents.slice(0, 3);
              const mobileDots = dayEvents.slice(0, 4);
              const mobileOverflow = Math.max(0, dayEvents.length - 4);
              const desktopOverflow = Math.max(0, dayEvents.length - 3);

              return (
                <div
                  key={key}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleDayClick(key)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleDayClick(key);
                    }
                  }}
                  className={`group relative flex flex-col justify-between p-1.5 sm:p-2 transition cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-primary min-h-[58px] sm:min-h-[108px] lg:min-h-[126px] ${
                    totalWeeks <= 5
                      ? "xl:min-h-[calc((100dvh-235px)/5)]"
                      : "xl:min-h-[calc((100dvh-235px)/6)]"
                  } ${
                    isSelected
                      ? "bg-primary/14 ring-1 ring-inset ring-primary/70"
                      : isToday
                        ? "bg-primary/8"
                        : inMonth
                          ? "bg-surface/92 hover:bg-surface-raised/95"
                          : "bg-surface/45 hover:bg-surface/70"
                  }`}
                >
                  {/* Top Row: Day Number + Hover Quick Add (Desktop) */}
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span
                      className={`inline-flex items-center justify-center tabular-nums leading-none ${
                        isToday
                          ? "h-5 min-w-5 sm:h-6 sm:min-w-6 rounded-full bg-primary px-1 text-[11px] sm:text-xs font-bold text-on-primary shadow-xs"
                          : `text-[11px] sm:text-xs font-semibold px-0.5 ${
                              inMonth ? "text-ink" : "text-subtle opacity-50"
                            }`
                      }`}
                    >
                      {day.getDate()}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectDate(key);
                        onCreateForDate(key);
                      }}
                      title={`Agregar evento el ${key}`}
                      aria-label={`Agregar evento el ${key}`}
                      className="hidden sm:inline-flex items-center justify-center rounded-md p-0.5 text-subtle opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-surface-soft hover:text-ink transition"
                    >
                      <Plus size={13} />
                    </button>
                  </div>

                  {/* Mobile: crisp color-coded dots (full titles live directly below in DayAgendaInlineCard — avoids unreadable "Pago ..." stubs) */}
                  {dayEvents.length > 0 && (
                    <div className="flex sm:hidden flex-wrap items-center gap-1 pt-1">
                      {mobileDots.map((ev) => {
                        const meta = CALENDAR_CATEGORY_META[ev.category];
                        return (
                          <span
                            key={ev.id}
                            aria-hidden="true"
                            style={{ backgroundColor: meta.dotColor }}
                            className={`h-2 w-2 rounded-full shrink-0 ${
                              ev.status === "COMPLETED" ? "opacity-45" : ""
                            }`}
                          />
                        );
                      })}
                      {mobileOverflow > 0 && (
                        <span className="text-[10px] font-semibold text-primary-bright tabular-nums leading-none">
                          +{mobileOverflow}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Desktop (>= sm): Miniature Event Preview Chips */}
                  <div className="hidden sm:flex flex-1 flex-col gap-1 min-w-0">
                    {previewChips.map((ev) => {
                      const meta = CALENDAR_CATEGORY_META[ev.category];
                      const finMeta = financeMetaByEventId?.[ev.id];
                      const respMeta = responsibilityMetaByEventId?.[ev.id];
                      const done = ev.status === "COMPLETED";
                      const highlighted = highlightedEventId === ev.id;
                      const startLabel = compactStartTime(ev);

                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (finMeta) {
                              handleDayClick(key);
                            } else {
                              onSelectDate(key);
                              onEditEvent(ev);
                            }
                          }}
                          title={`${respMeta ? "Por hacer · " : startLabel ? `${startLabel} · ` : "Todo el día · "}${ev.title}${finMeta?.amountLabel ? ` · ${finMeta.amountLabel}` : ""} (${finMeta ? finMeta.kindLabel : meta.label})`}
                          style={{
                            borderLeftColor: meta.dotColor,
                            backgroundColor: meta.tintBg,
                          }}
                          className={`flex items-center gap-1 w-full min-w-0 text-left rounded-md border-l-[3px] px-1.5 py-[3px] hover:brightness-110 transition ${
                            highlighted ? "ring-1 ring-primary" : ""
                          } ${done ? "opacity-55 line-through" : ""}`}
                        >
                          {respMeta && (
                            <CheckSquare
                              size={10}
                              aria-hidden="true"
                              className="shrink-0 text-primary-bright"
                            />
                          )}
                          {startLabel && (
                            <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums text-ink/80">
                              {startLabel}
                            </span>
                          )}
                          <span className="truncate text-[11px] font-medium leading-[1.15] text-ink">
                            {ev.title}
                          </span>
                          {finMeta?.amountLabel && (
                            <span className="hidden md:inline shrink-0 ml-auto font-mono text-[10px] font-semibold tabular-nums text-ink/80">
                              {finMeta.amountLabel}
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {desktopOverflow > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDayClick(key);
                        }}
                        className="inline-flex items-center self-start rounded px-1 py-0.5 text-[11px] font-semibold text-primary-bright hover:underline leading-tight"
                      >
                        +{desktopOverflow} más
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </GlassCard>

      {/* Mobile & Tablet (< 1024px): Selected Day Full Agenda Inline Directly Below Grid */}
      <DayAgendaInlineCard
        selectedDate={selectedDate}
        events={selectedEvents}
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

      {/* Desktop (>= 1024px): On-Demand Slide-Over Day Drawer (Keeps Grid 100% Wide by Default) */}
      <DayAgendaDrawer
        open={desktopDrawerOpen}
        onClose={() => setDesktopDrawerOpen(false)}
        selectedDate={selectedDate}
        events={selectedEvents}
        highlightedEventId={highlightedEventId}
        financeMetaByEventId={financeMetaByEventId}
        responsibilityMetaByEventId={responsibilityMetaByEventId}
        onOpenFinanceTarget={(targetTab) => {
          setDesktopDrawerOpen(false);
          onOpenFinanceTarget?.(targetTab);
        }}
        onCreateForDate={(ymd) => {
          setDesktopDrawerOpen(false);
          onCreateForDate(ymd);
        }}
        onEditEvent={(ev) => {
          setDesktopDrawerOpen(false);
          onEditEvent(ev);
        }}
        onToggleComplete={onToggleComplete}
        onSnoozeEvent={onSnoozeEvent}
        onAskColibriVoice={() => {
          setDesktopDrawerOpen(false);
          onAskColibriVoice();
        }}
      />
    </div>
  );
}
