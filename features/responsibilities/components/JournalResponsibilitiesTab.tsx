"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  BookMarked,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Mic,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { EmptyHint, GlassCard, PrimaryButton } from "@/components/ui/Glass";
import { todayISO } from "@/lib/plan-calendar";
import {
  CALENDAR_CATEGORIES,
  CALENDAR_CATEGORY_META,
  type CalendarCategory,
} from "@/features/calendar/types";
import { openColibriAssistant } from "@/features/calendar/hooks/use-calendar-events";
import {
  RESPONSIBILITY_HORIZONS,
  RESPONSIBILITY_HORIZON_META,
  type ResponsibilityHorizon,
  type ResponsibilityItem,
} from "../types";
import {
  bucketResponsibilities,
  formatMonthLabelEs,
  formatShortDateEs,
} from "../utils/responsibility-buckets";
import type {
  ResponsibilityCreatePayload,
  ResponsibilityUpdatePayload,
} from "../hooks/use-responsibilities";
import { ResponsibilityEditSheet } from "./ResponsibilityEditSheet";

type FilterId = "all" | "today" | "week" | "month" | "season" | "done";

type Props = {
  items: ResponsibilityItem[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  onCreate: (input: ResponsibilityCreatePayload) => Promise<ResponsibilityItem>;
  onUpdate: (
    id: string,
    patch: ResponsibilityUpdatePayload
  ) => Promise<ResponsibilityItem>;
  onToggleComplete: (item: ResponsibilityItem) => Promise<ResponsibilityItem>;
  onDelete: (id: string) => Promise<void>;
  onOpenJournalDate: (dateYmd: string) => void;
};

export function JournalResponsibilitiesTab({
  items,
  loading,
  saving,
  error,
  onCreate,
  onUpdate,
  onToggleComplete,
  onDelete,
  onOpenJournalDate,
}: Props) {
  const today = todayISO();
  const buckets = useMemo(
    () => bucketResponsibilities(items, today),
    [items, today]
  );

  const [filter, setFilter] = useState<FilterId>("all");
  const [title, setTitle] = useState("");
  const [horizon, setHorizon] = useState<ResponsibilityHorizon>("today");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [category, setCategory] = useState<CalendarCategory>("personal");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<ResponsibilityItem | null>(null);

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || saving) return;
    setFormError(null);
    try {
      await onCreate({
        title: cleanTitle,
        horizon,
        due_date: horizon === "season" ? null : dueDate.trim() || null,
        category,
        notes: notes.trim(),
        source: "MANUAL",
      });
      setTitle("");
      setDueDate("");
      setNotes("");
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "No se pudo guardar la responsabilidad."
      );
    }
  };

  const handleMoveToToday = async (item: ResponsibilityItem) => {
    try {
      await onUpdate(item.id, { horizon: "today", due_date: today });
    } catch {
      /* handled by hook/error state */
    }
  };

  const filterTabs: Array<{ id: FilterId; label: string; count: number }> = [
    { id: "all", label: "Todas", count: buckets.activeTotal },
    { id: "today", label: "Hoy", count: buckets.todayTotal },
    { id: "week", label: "Semana", count: buckets.week.length },
    { id: "month", label: "Mes", count: buckets.month.length },
    { id: "season", label: "Temporada", count: buckets.season.length },
    { id: "done", label: "Hechas", count: buckets.completed.length },
  ];

  const sections: Array<{
    key: string;
    title: string;
    subtitle: string;
    items: ResponsibilityItem[];
    urgent?: boolean;
  }> = useMemo(() => {
    if (filter === "done") {
      return [
        {
          key: "done",
          title: "Completadas",
          subtitle: "Responsabilidades cerradas recientemente",
          items: buckets.completed,
        },
      ];
    }

    const list: Array<{
      key: string;
      title: string;
      subtitle: string;
      items: ResponsibilityItem[];
      urgent?: boolean;
    }> = [];

    if ((filter === "all" || filter === "today") && buckets.overdue.length > 0) {
      list.push({
        key: "overdue",
        title: "Atrasadas",
        subtitle: "Pendientes de días anteriores que siguen abiertas",
        items: buckets.overdue,
        urgent: true,
      });
    }
    if (filter === "all" || filter === "today") {
      list.push({
        key: "today",
        title: "Hoy",
        subtitle: "Lo concreto para hoy",
        items: buckets.today,
      });
    }
    if (filter === "all" || filter === "week") {
      list.push({
        key: "week",
        title: "Esta semana",
        subtitle: "Compromisos para esta semana",
        items: buckets.week,
      });
    }
    if (filter === "all" || filter === "month") {
      list.push({
        key: "month",
        title: "Este mes",
        subtitle: formatMonthLabelEs(today.slice(0, 7)),
        items: buckets.month,
      });
    }
    if (filter === "all" || filter === "season") {
      list.push({
        key: "season",
        title: "Responsabilidades de la temporada",
        subtitle: "Sin fecha fija — visibles también en tu calendario",
        items: buckets.season,
      });
    }
    if (filter === "all" && buckets.upcoming.length > 0) {
      list.push({
        key: "upcoming",
        title: "Más adelante",
        subtitle: "Programadas para fechas futuras",
        items: buckets.upcoming,
      });
    }

    return filter === "all" ? list.filter((s) => s.items.length > 0) : list;
  }, [buckets, filter, today]);

  return (
    <div className="space-y-4">
      {/* Quick Capture Bar */}
      <GlassCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Cosas por hacer — Hoy, Semana, Mes y Temporada
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Anota lo que nace de tu diario. Si no eliges fecha fija, aparecerá en tu calendario como responsabilidad de la temporada.
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => openColibriAssistant({ voice: true })}
              className="inline-flex items-center gap-1.5 min-h-9 rounded-xl border border-primary/45 bg-primary/14 px-3 text-xs font-semibold text-ink hover:bg-primary/22 transition cursor-pointer"
            >
              <Mic size={13} className="text-primary-bright" aria-hidden="true" />
              <span>Preguntar a Colibrí</span>
            </button>
            <Link
              href="/calendario"
              className="inline-flex items-center gap-1.5 min-h-9 rounded-xl border border-line bg-surface-soft px-3 text-xs font-medium text-ink hover:bg-hover transition"
            >
              <CalendarDays size={13} className="text-primary-bright" aria-hidden="true" />
              <span className="hidden sm:inline">Ver calendario</span>
            </Link>
          </div>
        </div>

        <form onSubmit={(e) => void handleQuickCreate(e)} className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Llamar al contador, ordenar finanzas del mes, caminar con integridad…"
              aria-label="Nueva responsabilidad"
              className="input-field text-sm flex-1 min-h-11"
              maxLength={200}
            />
            <PrimaryButton
              type="submit"
              disabled={!title.trim() || saving}
              className="min-h-11 !px-4 inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Plus size={15} aria-hidden="true" />
              <span>Agregar</span>
            </PrimaryButton>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Elegir horizonte"
            >
              {RESPONSIBILITY_HORIZONS.map((h) => {
                const meta = RESPONSIBILITY_HORIZON_META[h];
                const active = horizon === h;
                return (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setHorizon(h);
                      if (h === "season") setDueDate("");
                    }}
                    className={`min-h-8 rounded-full border px-3 text-xs transition-colors cursor-pointer ${
                      active
                        ? "border-primary bg-primary text-on-primary font-semibold"
                        : "border-line bg-surface-soft text-muted hover:text-ink hover:bg-hover"
                    }`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-expanded={showAdvanced}
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-ink transition cursor-pointer"
            >
              <span>Fecha exacta y detalles</span>
              {showAdvanced ? (
                <ChevronUp size={14} aria-hidden="true" />
              ) : (
                <ChevronDown size={14} aria-hidden="true" />
              )}
            </button>
          </div>

          {showAdvanced && (
            <div className="rounded-2xl border border-line bg-surface-soft/55 p-3 grid gap-3 sm:grid-cols-2">
              {horizon !== "season" && (
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-muted">
                    Fecha concreta en calendario (opcional)
                  </span>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="input-field !py-1.5 text-xs tabular-nums"
                  />
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-muted">Área</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CalendarCategory)}
                  className="input-field !py-1.5 text-xs"
                >
                  {CALENDAR_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {CALENDAR_CATEGORY_META[cat].label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 sm:col-span-2">
                <span className="text-[11px] font-medium text-muted">
                  Nota breve (opcional)
                </span>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contexto o siguiente paso…"
                  className="input-field !py-1.5 text-xs"
                  maxLength={500}
                />
              </label>
            </div>
          )}

          {formError && (
            <p className="text-xs text-danger-text">{formError}</p>
          )}
        </form>
      </GlassCard>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filtrar responsabilidades">
        {filterTabs.map((t) => {
          const active = filter === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(t.id)}
              className={`inline-flex items-center gap-1.5 min-h-9 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? "border-primary bg-primary text-on-primary font-semibold"
                  : "border-line bg-surface-soft text-muted hover:text-ink hover:bg-hover"
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`tabular-nums text-[11px] ${
                  active ? "text-on-primary" : "text-subtle"
                }`}
              >
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger-text">
          {error}
        </div>
      )}

      {/* Responsibility Sections */}
      {loading && items.length === 0 ? (
        <GlassCard className="p-6 text-center text-sm text-muted">
          Cargando tus responsabilidades…
        </GlassCard>
      ) : sections.length === 0 ||
        sections.every((sec) => sec.items.length === 0) ? (
        <EmptyHint>
          {filter === "done"
            ? "Todavía no has completado responsabilidades."
            : filter === "all"
              ? "Aún no tienes responsabilidades registradas. Agrega una arriba, extráela desde tu diario de hoy o díctasela a Colibrí."
              : "No hay responsabilidades pendientes en este horizonte."}
        </EmptyHint>
      ) : (
        <div className="space-y-4">
          {sections.map((section) => (
            <GlassCard key={section.key} className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <h3
                    className={`text-sm font-semibold ${
                      section.urgent ? "text-warning" : "text-ink"
                    }`}
                  >
                    {section.title}
                  </h3>
                  <p className="text-xs text-subtle">{section.subtitle}</p>
                </div>
                <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[11px] font-mono tabular-nums text-subtle">
                  {section.items.length}
                </span>
              </div>

              {section.items.length === 0 ? (
                <p className="text-xs text-muted py-1">
                  Sin pendientes aquí por ahora.
                </p>
              ) : (
                <ul className="space-y-2">
                  {section.items.map((item) => {
                    const isDone = item.status === "done";
                    const isOverdue =
                      !isDone && Boolean(item.due_date && item.due_date < today);
                    const catMeta = CALENDAR_CATEGORY_META[item.category];
                    const hMeta = RESPONSIBILITY_HORIZON_META[item.horizon];

                    return (
                      <li
                        key={item.id}
                        className={`rounded-2xl border p-3 transition-colors ${
                          isOverdue
                            ? "border-warning-line bg-warning-soft/35"
                            : "border-line bg-surface-soft/55 hover:border-primary/40"
                        } ${isDone ? "opacity-70" : ""}`}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => void onToggleComplete(item)}
                            aria-label={
                              isDone
                                ? `Reabrir ${item.title}`
                                : `Completar ${item.title}`
                            }
                            className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition cursor-pointer ${
                              isDone
                                ? "border-success-line bg-success-soft text-success"
                                : "border-line-strong bg-surface-raised text-transparent hover:border-primary hover:text-primary-bright"
                            }`}
                          >
                            <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                          </button>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <p
                              className={`text-sm font-medium leading-snug ${
                                isDone
                                  ? "line-through text-muted"
                                  : "text-ink"
                              }`}
                            >
                              {item.title}
                            </p>

                            {item.notes.trim() && (
                              <p className="text-xs text-muted leading-relaxed line-clamp-2">
                                {item.notes}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${hMeta.badgeClass}`}
                              >
                                <Compass size={10} aria-hidden="true" />
                                {hMeta.shortLabel}
                              </span>

                              {item.due_date && (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums ${
                                    isOverdue
                                      ? "border-warning-line bg-warning-soft text-warning"
                                      : "border-line bg-surface-raised text-muted"
                                  }`}
                                >
                                  <Clock size={10} aria-hidden="true" />
                                  {isOverdue
                                    ? `Atrasada · ${formatShortDateEs(item.due_date)}`
                                    : item.due_date === today
                                      ? "Hoy"
                                      : formatShortDateEs(item.due_date)}
                                </span>
                              )}

                              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-raised px-2 py-0.5 text-[10px] text-muted">
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: catMeta.dotColor }}
                                />
                                {catMeta.label}
                              </span>

                              {item.source_journal_date && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenJournalDate(item.source_journal_date!)
                                  }
                                  className="inline-flex items-center gap-1 rounded-full border border-spiritual-line bg-spiritual-soft px-2 py-0.5 text-[10px] font-medium text-spiritual hover:brightness-110 transition cursor-pointer"
                                >
                                  <BookMarked size={10} aria-hidden="true" />
                                  Del diario · {formatShortDateEs(item.source_journal_date)}
                                </button>
                              )}

                              {item.source === "AGENT" && (
                                <span className="inline-flex items-center gap-0.5 rounded-full border border-line bg-surface-raised px-1.5 py-0.5 text-[10px] text-subtle">
                                  <Sparkles size={9} aria-hidden="true" />
                                  Colibrí
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {!isDone && item.due_date !== today && (
                              <button
                                type="button"
                                onClick={() => void handleMoveToToday(item)}
                                title="Mover para hoy"
                                className="hidden sm:inline-flex items-center min-h-8 rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-muted hover:text-ink hover:border-primary/50 transition cursor-pointer"
                              >
                                Hoy
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingItem(item)}
                              aria-label={`Editar ${item.title}`}
                              title="Editar"
                              className="inline-flex items-center justify-center min-h-8 min-w-8 rounded-lg border border-line bg-surface-raised text-muted hover:text-ink hover:border-primary/50 transition cursor-pointer"
                            >
                              <Pencil size={13} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDelete(item.id)}
                              aria-label={`Eliminar ${item.title}`}
                              title="Eliminar"
                              className="inline-flex items-center justify-center min-h-8 min-w-8 rounded-lg border border-line bg-surface-raised text-muted hover:text-danger-text hover:border-danger-line transition cursor-pointer"
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </GlassCard>
          ))}
        </div>
      )}

      {editingItem && (
        <ResponsibilityEditSheet
          key={`${editingItem.id}-${editingItem.updated_at}`}
          item={editingItem}
          saving={saving}
          onSave={async (id, patch) => {
            await onUpdate(id, patch);
          }}
          onDelete={async (id) => {
            await onDelete(id);
          }}
          onClose={() => setEditingItem(null)}
        />
      )}
    </div>
  );
}
