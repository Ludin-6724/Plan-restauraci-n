"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowRight, Check, CheckSquare, Compass, Mic } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import { todayISO } from "@/lib/plan-calendar";
import { CALENDAR_CATEGORY_META } from "@/features/calendar/types";
import { openColibriAssistant } from "@/features/calendar/hooks/use-calendar-events";
import { useResponsibilities } from "../hooks/use-responsibilities";
import {
  bucketResponsibilities,
  formatShortDateEs,
} from "../utils/responsibility-buckets";

/**
 * Compact Home (`/`) card showing today's & overdue responsibilities (plus season count).
 * Renders nothing when there are zero active responsibilities so the Home screen stays calm.
 */
export function ResponsibilitiesQuickCard() {
  const today = todayISO();
  const { items, loading, toggleComplete } = useResponsibilities({
    includeDone: false,
  });

  const buckets = useMemo(
    () => bucketResponsibilities(items, today),
    [items, today]
  );

  if (loading || buckets.activeTotal === 0) return null;

  const focusItems = [...buckets.overdue, ...buckets.today].slice(0, 4);
  const showingToday = focusItems.length > 0;
  const fallbackItems = showingToday
    ? []
    : [...buckets.week, ...buckets.season].slice(0, 3);
  const visible = showingToday ? focusItems : fallbackItems;

  return (
    <GlassCard className="border-primary/30 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink flex items-center gap-1.5 tabular-nums">
            <CheckSquare size={16} className="text-primary-bright shrink-0" aria-hidden="true" />
            <span>
              {buckets.todayTotal > 0
                ? `${buckets.todayTotal} ${buckets.todayTotal === 1 ? "responsabilidad hoy" : "responsabilidades hoy"}`
                : `${buckets.activeTotal} ${buckets.activeTotal === 1 ? "responsabilidad activa" : "responsabilidades activas"}`}
            </span>
          </h2>
          <p className="text-xs text-muted mt-0.5 tabular-nums">
            {buckets.week.length > 0 ? `${buckets.week.length} esta semana` : ""}
            {buckets.week.length > 0 && buckets.season.length > 0 ? " · " : ""}
            {buckets.season.length > 0
              ? `${buckets.season.length} de la temporada`
              : buckets.week.length === 0
                ? "Nacidas de tu diario y listas en calendario"
                : ""}
          </p>
        </div>
        <Link
          href="/diario?tab=hacer"
          className="text-xs text-primary-bright hover:underline shrink-0 inline-flex items-center gap-0.5"
        >
          <span>Por hacer</span>
          <ArrowRight size={12} aria-hidden="true" />
        </Link>
      </div>

      {visible.length > 0 && (
        <ul className="space-y-1.5">
          {visible.map((item) => {
            const catMeta = CALENDAR_CATEGORY_META[item.category];
            const isOverdue = Boolean(item.due_date && item.due_date < today);
            return (
              <li
                key={item.id}
                className="rounded-xl border border-line bg-surface-soft/55 px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => void toggleComplete(item)}
                    aria-label={`Completar ${item.title}`}
                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-line-strong bg-surface-raised text-transparent hover:border-primary hover:text-primary-bright transition cursor-pointer"
                  >
                    <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                  </button>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink truncate">
                      {item.title}
                    </p>
                    <div className="flex items-center gap-1.5 text-[10px] text-subtle">
                      <span
                        className="h-1.5 w-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: catMeta.dotColor }}
                      />
                      <span>{catMeta.shortLabel}</span>
                      {isOverdue && item.due_date && (
                        <span className="text-warning font-medium">
                          · Atrasada ({formatShortDateEs(item.due_date)})
                        </span>
                      )}
                      {!item.due_date && item.horizon === "season" && (
                        <span className="inline-flex items-center gap-0.5 text-spiritual">
                          · <Compass size={9} aria-hidden="true" /> Temporada
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => openColibriAssistant({ voice: true })}
          className="inline-flex items-center gap-1.5 rounded-xl border border-primary/45 bg-primary/14 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-primary/22 transition cursor-pointer"
        >
          <Mic size={12} className="text-primary-bright" aria-hidden="true" />
          <span>Preguntar a Colibrí</span>
        </button>
        <Link
          href="/diario?tab=hacer"
          className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-soft px-3 py-1.5 text-xs font-medium text-ink hover:border-primary/50 transition"
        >
          <span>Ver todas</span>
        </Link>
      </div>
    </GlassCard>
  );
}
