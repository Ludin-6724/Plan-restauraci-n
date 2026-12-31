"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BookMarked,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Pencil,
} from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import { todayISO } from "@/lib/plan-calendar";
import { CALENDAR_CATEGORY_META } from "../types";
import type { ResponsibilityItem } from "@/features/responsibilities/types";
import { formatShortDateEs } from "@/features/responsibilities/utils/responsibility-buckets";
import type { UnscheduledHorizonResponsibilities } from "../utils/responsibilities-calendar-overlay";

type Props = {
  groups: UnscheduledHorizonResponsibilities;
  onToggleComplete: (item: ResponsibilityItem) => void;
  onAssignDate: (item: ResponsibilityItem, dateYmd: string) => void;
  onEdit: (item: ResponsibilityItem) => void;
};

/**
 * Displays responsibilities without a fixed calendar day ("Responsabilidades de la temporada",
 * plus undated week/month commitments and overdue items) cleanly inside `/calendario`.
 */
export function SeasonResponsibilitiesPanel({
  groups,
  onToggleComplete,
  onAssignDate,
  onEdit,
}: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const [pickingDateId, setPickingDateId] = useState<string | null>(null);
  const today = todayISO();

  if (groups.totalCount === 0) return null;

  const sections: Array<{
    key: string;
    label: string;
    hint: string;
    items: ResponsibilityItem[];
    urgent?: boolean;
  }> = [
    ...(groups.overdue.length > 0
      ? [
          {
            key: "overdue",
            label: "Atrasadas",
            hint: "Pendientes de días anteriores",
            items: groups.overdue,
            urgent: true,
          },
        ]
      : []),
    ...(groups.week.length > 0
      ? [
          {
            key: "week",
            label: "Esta semana (sin día fijo)",
            hint: "Compromisos para esta semana",
            items: groups.week,
          },
        ]
      : []),
    ...(groups.month.length > 0
      ? [
          {
            key: "month",
            label: "Este mes (sin día fijo)",
            hint: "Enfoque mensual abierto",
            items: groups.month,
          },
        ]
      : []),
    ...(groups.season.length > 0
      ? [
          {
            key: "season",
            label: "Responsabilidades de la temporada",
            hint: "Sin fecha concreta — nacidas de tu diario o propósito",
            items: groups.season,
          },
        ]
      : []),
  ];

  return (
    <GlassCard className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((c) => !c)}
          className="inline-flex items-center gap-2 text-left cursor-pointer"
        >
          <Compass size={16} className="text-spiritual shrink-0" aria-hidden="true" />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-ink">
                Responsabilidades de la temporada
              </h2>
              <span className="rounded-full border border-spiritual-line bg-spiritual-soft px-2 py-0.5 text-[10px] font-semibold tabular-nums text-spiritual">
                {groups.totalCount}
              </span>
            </div>
            <p className="text-xs text-subtle">
              Pendientes sin día fijo (temporada, mes y semana) — puedes marcarlos o asignarles un día del calendario.
            </p>
          </div>
          {collapsed ? (
            <ChevronDown size={15} className="text-muted shrink-0" aria-hidden="true" />
          ) : (
            <ChevronUp size={15} className="text-muted shrink-0" aria-hidden="true" />
          )}
        </button>

        <Link
          href="/diario?tab=hacer"
          className="inline-flex items-center gap-1 text-xs font-medium text-primary-bright hover:underline shrink-0"
        >
          <span>Abrir en Diario</span>
          <ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      </div>

      {!collapsed && (
        <div className="space-y-3 pt-1">
          {sections.map((section) => (
            <div key={section.key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <h3
                  className={`text-xs font-semibold ${
                    section.urgent ? "text-warning" : "text-muted"
                  }`}
                >
                  {section.label}
                </h3>
                <span className="text-[11px] font-mono tabular-nums text-subtle">
                  {section.items.length}
                </span>
              </div>

              <ul className="grid gap-2 md:grid-cols-2">
                {section.items.map((item) => {
                  const catMeta = CALENDAR_CATEGORY_META[item.category];
                  const isPickingDate = pickingDateId === item.id;

                  return (
                    <li
                      key={item.id}
                      className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
                        section.urgent
                          ? "border-warning-line bg-warning-soft/30"
                          : "border-line bg-surface-soft/55 hover:border-primary/40"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() => onToggleComplete(item)}
                          aria-label={`Completar ${item.title}`}
                          className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-line-strong bg-surface-raised text-transparent hover:border-primary hover:text-primary-bright transition cursor-pointer"
                        >
                          <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                        </button>

                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-xs sm:text-sm font-medium text-ink leading-snug">
                            {item.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-raised px-2 py-0.5 text-[10px] text-muted">
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: catMeta.dotColor }}
                              />
                              {catMeta.label}
                            </span>

                            {item.due_date && (
                              <span className="rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-medium tabular-nums text-warning">
                                {formatShortDateEs(item.due_date)}
                              </span>
                            )}

                            {item.source_journal_date && (
                              <Link
                                href={`/diario?date=${item.source_journal_date}`}
                                className="inline-flex items-center gap-1 rounded-full border border-spiritual-line bg-spiritual-soft px-2 py-0.5 text-[10px] font-medium text-spiritual hover:brightness-110 transition"
                              >
                                <BookMarked size={9} aria-hidden="true" />
                                Diario · {formatShortDateEs(item.source_journal_date)}
                              </Link>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onAssignDate(item, today)}
                            title="Pasar para hoy en el calendario"
                            className="inline-flex items-center min-h-7 rounded-lg border border-line bg-surface-raised px-2 text-[10px] font-medium text-muted hover:text-ink hover:border-primary/50 transition cursor-pointer"
                          >
                            Hoy
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPickingDateId(isPickingDate ? null : item.id)
                            }
                            aria-label={`Asignar fecha a ${item.title}`}
                            title="Asignar día en el calendario"
                            className="inline-flex items-center justify-center min-h-7 min-w-7 rounded-lg border border-line bg-surface-raised text-muted hover:text-ink hover:border-primary/50 transition cursor-pointer"
                          >
                            <CalendarPlus size={12} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEdit(item)}
                            aria-label={`Editar ${item.title}`}
                            title="Editar"
                            className="inline-flex items-center justify-center min-h-7 min-w-7 rounded-lg border border-line bg-surface-raised text-muted hover:text-ink hover:border-primary/50 transition cursor-pointer"
                          >
                            <Pencil size={12} aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {isPickingDate && (
                        <div className="flex items-center gap-2 pt-1 border-t border-line/60">
                          <input
                            type="date"
                            defaultValue={item.due_date ?? today}
                            aria-label={`Elegir fecha para ${item.title}`}
                            onChange={(e) => {
                              const picked = e.target.value;
                              if (picked) {
                                onAssignDate(item, picked);
                                setPickingDateId(null);
                              }
                            }}
                            className="input-field !py-1 text-xs tabular-nums flex-1"
                          />
                          <button
                            type="button"
                            onClick={() => setPickingDateId(null)}
                            className="text-[11px] text-muted hover:text-ink px-2 py-1 cursor-pointer"
                          >
                            Cerrar
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </GlassCard>
  );
}
