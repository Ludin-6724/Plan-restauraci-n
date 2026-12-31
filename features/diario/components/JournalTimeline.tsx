"use client";

import { useMemo, useState } from "react";
import { CheckSquare, Lightbulb, Pencil, Pin, Search } from "lucide-react";
import type { JournalEntry, JournalMood, SermonIdea } from "@/lib/types";
import type { ResponsibilityItem } from "@/features/responsibilities/types";
import { EmptyHint, GlassCard } from "@/components/ui/Glass";
import { NotesPreview } from "@/components/editor/NotesPreview";
import { JOURNAL_MOODS, JOURNAL_MOOD_MAP } from "../constants";
import {
  filterJournalEntries,
  formatJournalDateLong,
  groupEntriesByMonth,
} from "../utils/journal-helpers";

type Props = {
  entries: JournalEntry[];
  ideasByDate: Map<string, SermonIdea[]>;
  responsibilitiesByDate?: Map<string, ResponsibilityItem[]>;
  onOpenDate: (date: string) => void;
  onTogglePin: (date: string) => void;
  onSowFromEntry: (entry: JournalEntry) => void;
  onCreateResponsibilityFromEntry?: (entry: JournalEntry) => void;
  onEditIdea: (idea: SermonIdea) => void;
};

export function JournalTimeline({
  entries,
  ideasByDate,
  responsibilitiesByDate,
  onOpenDate,
  onTogglePin,
  onSowFromEntry,
  onCreateResponsibilityFromEntry,
  onEditIdea,
}: Props) {
  const [query, setQuery] = useState("");
  const [mood, setMood] = useState<JournalMood | "all">("all");
  const [onlyPinned, setOnlyPinned] = useState(false);
  const [onlyWithIdeas, setOnlyWithIdeas] = useState(false);

  const filtered = useMemo(
    () =>
      filterJournalEntries(entries, ideasByDate, {
        query,
        mood,
        onlyPinned,
        onlyWithIdeas,
      }),
    [entries, ideasByDate, mood, onlyPinned, onlyWithIdeas, query]
  );

  const groups = useMemo(() => groupEntriesByMonth(filtered), [filtered]);
  const hasFilters = Boolean(query.trim() || mood !== "all" || onlyPinned || onlyWithIdeas);

  return (
    <div className="space-y-4">
      <GlassCard className="space-y-3">
        <label className="relative block">
          <span className="sr-only">Buscar en el diario</span>
          <Search
            size={16}
            aria-hidden="true"
            className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por gratitud, verdad, reflexión, título o idea…"
            className="input-field !pl-9"
          />
        </label>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={onlyWithIdeas}
            onClick={() => setOnlyWithIdeas((v) => !v)}
            className={`inline-flex items-center gap-1.5 min-h-9 rounded-full border px-3 text-xs font-medium transition-colors ${
              onlyWithIdeas
                ? "border-spiritual-line bg-spiritual-soft text-spiritual font-semibold"
                : "border-line bg-surface-soft text-muted hover:text-ink hover:bg-hover"
            }`}
          >
            <Lightbulb size={12} aria-hidden="true" />
            Con ideas de prédica
          </button>

          <button
            type="button"
            aria-pressed={onlyPinned}
            onClick={() => setOnlyPinned((v) => !v)}
            className={`inline-flex items-center gap-1.5 min-h-9 rounded-full border px-3 text-xs font-medium transition-colors ${
              onlyPinned
                ? "border-primary bg-primary text-on-primary font-semibold"
                : "border-line bg-surface-soft text-muted hover:text-ink hover:bg-hover"
            }`}
          >
            <Pin size={12} aria-hidden="true" />
            Destacadas
          </button>

          <span className="mx-1 h-4 w-px bg-line hidden sm:inline-block" aria-hidden="true" />

          {JOURNAL_MOODS.map((m) => {
            const active = mood === m.key;
            return (
              <button
                key={m.key}
                type="button"
                aria-pressed={active}
                onClick={() => setMood(active ? "all" : m.key)}
                className={`min-h-9 rounded-full border px-2.5 text-xs transition-colors ${
                  active
                    ? m.activeClass
                    : "border-line bg-surface-soft/70 text-muted hover:text-ink hover:bg-hover"
                }`}
              >
                {m.label}
              </button>
            );
          })}

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setMood("all");
                setOnlyPinned(false);
                setOnlyWithIdeas(false);
              }}
              className="ml-auto text-xs text-primary underline underline-offset-4 hover:text-primary-bright"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      </GlassCard>

      {groups.length === 0 ? (
        <EmptyHint>
          {hasFilters
            ? "No hay entradas que coincidan con los filtros actuales."
            : "Aún no tienes entradas guardadas. Empieza hoy en la pestaña Hoy."}
        </EmptyHint>
      ) : (
        groups.map((group) => (
          <section key={group.monthKey} className="space-y-2.5" aria-label={group.label}>
            <div className="flex items-center justify-between px-1">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                {group.label}
              </h3>
              <span className="text-xs text-subtle tabular-nums">
                {group.entries.length}{" "}
                {group.entries.length === 1 ? "entrada" : "entradas"}
              </span>
            </div>

            <ul className="space-y-3">
              {group.entries.map((entry) => {
                const moodMeta = entry.mood ? JOURNAL_MOOD_MAP[entry.mood] : null;
                const linkedIdeas = ideasByDate.get(entry.date) ?? [];
                const linkedResponsibilities =
                  responsibilitiesByDate?.get(entry.date) ?? [];
                return (
                  <li key={entry.id}>
                    <GlassCard className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-medium text-primary-bright">
                              {formatJournalDateLong(entry.date)}
                            </span>
                            <span className="text-[11px] font-mono text-subtle tabular-nums">
                              {entry.date}
                            </span>
                            {moodMeta && (
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${moodMeta.badgeClass}`}
                              >
                                {moodMeta.label}
                              </span>
                            )}
                          </div>
                          {entry.title?.trim() && (
                            <h4 className="font-serif text-base font-semibold text-ink">
                              {entry.title}
                            </h4>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-pressed={Boolean(entry.pinned)}
                            aria-label={
                              entry.pinned ? "Quitar de destacadas" : "Destacar esta entrada"
                            }
                            onClick={() => onTogglePin(entry.date)}
                            className={`inline-flex items-center justify-center min-h-10 min-w-10 rounded-xl border transition-colors ${
                              entry.pinned
                                ? "border-spiritual-line bg-spiritual-soft text-spiritual"
                                : "border-line bg-surface-soft text-muted hover:text-ink hover:bg-hover"
                            }`}
                          >
                            <Pin size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenDate(entry.date)}
                            className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-xl border border-line bg-surface-soft text-xs font-medium text-ink hover:bg-hover transition-colors"
                          >
                            <Pencil size={13} aria-hidden="true" />
                            Editar
                          </button>
                          {onCreateResponsibilityFromEntry && (
                            <button
                              type="button"
                              onClick={() => onCreateResponsibilityFromEntry(entry)}
                              className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-xl border border-primary/40 bg-primary/14 text-xs font-semibold text-primary-bright hover:bg-primary/22 transition cursor-pointer"
                            >
                              <CheckSquare size={13} aria-hidden="true" />
                              <span className="hidden sm:inline">Por hacer</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSowFromEntry(entry)}
                            className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-xl border border-spiritual-line bg-spiritual-soft text-xs font-semibold text-spiritual hover:brightness-110 transition"
                          >
                            <Lightbulb size={13} aria-hidden="true" />
                            <span className="hidden sm:inline">Sembrar idea</span>
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5 text-sm leading-relaxed">
                        {entry.gracias.trim() && (
                          <p className="text-ink border-l-2 border-l-spiritual pl-2.5">
                            <span className="text-xs font-semibold text-spiritual mr-1.5">
                              Gracias:
                            </span>
                            {entry.gracias}
                          </p>
                        )}
                        {entry.verdad.trim() && (
                          <p className="text-ink border-l-2 border-l-primary pl-2.5">
                            <span className="text-xs font-semibold text-primary-bright mr-1.5">
                              Verdad:
                            </span>
                            {entry.verdad}
                          </p>
                        )}
                        {entry.manana_hare.trim() && (
                          <p className="text-ink border-l-2 border-l-info pl-2.5">
                            <span className="text-xs font-semibold text-info mr-1.5">
                              Mañana:
                            </span>
                            {entry.manana_hare}
                          </p>
                        )}
                      </div>

                      {entry.reflection?.trim() && (
                        <div className="rounded-xl border border-reader-line bg-reader/70 px-3 py-2.5">
                          <NotesPreview text={entry.reflection} maxBlocks={4} />
                        </div>
                      )}

                      {entry.weekly_notes.trim() && (
                        <p className="text-xs text-muted rounded-xl bg-sunken px-3 py-2">
                          <span className="font-semibold text-subtle">Semanal: </span>
                          {entry.weekly_notes}
                        </p>
                      )}

                      {linkedResponsibilities.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-line/70">
                          <span className="text-[11px] font-medium text-subtle mr-0.5">
                            Por hacer:
                          </span>
                          {linkedResponsibilities.map((r) => (
                            <span
                              key={r.id}
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                                r.status === "done"
                                  ? "border-success-line bg-success-soft text-success line-through"
                                  : "border-primary/40 bg-primary/12 text-primary-bright"
                              }`}
                            >
                              <CheckSquare size={11} aria-hidden="true" />
                              {r.title}
                            </span>
                          ))}
                        </div>
                      )}

                      {linkedIdeas.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-line/70">
                          <span className="text-[11px] font-medium text-subtle mr-0.5">
                            Ideas sembradas:
                          </span>
                          {linkedIdeas.map((idea) => (
                            <button
                              key={idea.id}
                              type="button"
                              onClick={() => onEditIdea(idea)}
                              className="inline-flex items-center gap-1 rounded-full border border-spiritual-line bg-spiritual-soft px-2.5 py-1 text-[11px] font-semibold text-spiritual hover:brightness-110 transition"
                            >
                              <Lightbulb size={11} aria-hidden="true" />
                              {idea.title}
                            </button>
                          ))}
                        </div>
                      )}
                    </GlassCard>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
