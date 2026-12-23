"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, Feather, Lightbulb, Plus, Search, Trash2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import { useData } from "@/lib/data-context";
import type { SermonIdea } from "@/lib/types";
import { EmptyHint, GlassCard } from "@/components/ui/Glass";
import { useUndoToast } from "@/components/ui/UndoToast";
import { formatJournalDateShort } from "@/features/diario/utils/journal-helpers";
import { SERMON_STATUS } from "../constants";
import { formatPassageRef } from "../utils/passage-ref";
import { filterSermonIdeas, type SermonIdeaSourceFilter } from "../utils/sermon-ideas";
import { NotesPreview } from "./NotesPreview";

type Props = {
  onEdit: (idea: SermonIdea) => void;
  onGoToPassage: (idea: SermonIdea) => void;
  onGoStudy: () => void;
  onNewFreeIdea: () => void;
};

export function SermonIdeasList({ onEdit, onGoToPassage, onGoStudy, onNewFreeIdea }: Props) {
  const { data, deleteSermonIdea, restoreSermonIdea } = useData();
  const { showToast } = useUndoToast();
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<SermonIdeaSourceFilter>("all");

  const ideas = useMemo(() => data.sermon_ideas ?? [], [data.sermon_ideas]);
  const fromJournalCount = useMemo(
    () => ideas.filter((i) => Boolean(i.source_journal_date || i.source_journal_id)).length,
    [ideas]
  );
  const withPassageCount = useMemo(
    () => ideas.filter((i) => Boolean(i.book_key.trim())).length,
    [ideas]
  );
  const filtered = useMemo(
    () => filterSermonIdeas(ideas, query, sourceFilter),
    [ideas, query, sourceFilter]
  );

  const remove = (idea: SermonIdea) => {
    deleteSermonIdea(idea.id);
    showToast({ message: `Idea “${idea.title}” eliminada`, onUndo: () => restoreSermonIdea(idea) });
  };

  return (
    <div className="space-y-4">
      <GlassCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-ink">Ideas de prédica</h2>
            <p className="text-xs text-muted">
              Captúralas mientras estudias un pasaje, siémbralas desde tu diario o crea una idea libre.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onNewFreeIdea}
              className="inline-flex items-center gap-1.5 min-h-11 px-3.5 rounded-xl border border-primary/40 bg-primary/15 text-sm font-semibold text-ink hover:bg-primary/20 transition"
            >
              <Plus size={16} aria-hidden="true" />
              Nueva idea
            </button>
            <button
              type="button"
              onClick={onGoStudy}
              className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-xl border border-line bg-surface-soft text-xs font-medium text-ink hover:bg-hover transition"
            >
              <BookOpen size={15} aria-hidden="true" />
              Desde un pasaje
            </button>
          </div>
        </div>
        {ideas.length > 0 && (
          <div className="space-y-2.5">
            <label className="relative block">
              <span className="sr-only">Buscar ideas</span>
              <Search size={16} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
              <input
                type="search"
                className="input-field !pl-9"
                placeholder="Buscar por título, pasaje, diario o contenido…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar origen de ideas">
              <button
                type="button"
                aria-pressed={sourceFilter === "all"}
                onClick={() => setSourceFilter("all")}
                className={`min-h-8 rounded-full border px-3 text-xs font-medium transition-colors ${
                  sourceFilter === "all"
                    ? "border-primary bg-primary text-on-primary"
                    : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
                }`}
              >
                Todas ({ideas.length})
              </button>
              <button
                type="button"
                aria-pressed={sourceFilter === "diario"}
                onClick={() => setSourceFilter((f) => (f === "diario" ? "all" : "diario"))}
                className={`inline-flex items-center gap-1 min-h-8 rounded-full border px-3 text-xs font-medium transition-colors ${
                  sourceFilter === "diario"
                    ? "border-spiritual-line bg-spiritual-soft text-spiritual font-semibold"
                    : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
                }`}
              >
                <Feather size={12} aria-hidden="true" />
                Del diario ({fromJournalCount})
              </button>
              <button
                type="button"
                aria-pressed={sourceFilter === "pasaje"}
                onClick={() => setSourceFilter((f) => (f === "pasaje" ? "all" : "pasaje"))}
                className={`inline-flex items-center gap-1 min-h-8 rounded-full border px-3 text-xs font-medium transition-colors ${
                  sourceFilter === "pasaje"
                    ? "border-primary bg-primary text-on-primary"
                    : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
                }`}
              >
                <BookOpen size={12} aria-hidden="true" />
                Con pasaje ({withPassageCount})
              </button>
            </div>
          </div>
        )}
      </GlassCard>

      {ideas.length === 0 ? (
        <EmptyHint>
          Todavía no tienes ideas de prédica. Mientras estudias un pasaje, toca 💡 o siembra una directamente desde tu diario.
        </EmptyHint>
      ) : (
        SERMON_STATUS.map((status) => {
          const group = filtered.filter((i) => i.status === status.key);
          if (group.length === 0) return null;
          return (
            <section key={status.key} className="space-y-2" aria-label={status.label}>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                {status.label} · {group.length}
              </h3>
              <ul className="grid gap-3 md:grid-cols-2">
                {group.map((idea) => {
                  const refLabel = formatPassageRef({
                    bookKey: idea.book_key,
                    chapter: idea.chapter,
                    verseStart: idea.verse_start,
                    verseEnd: idea.verse_end,
                  });
                  return (
                    <li key={idea.id}>
                      <GlassCard className="h-full space-y-2.5">
                        <div className="flex items-start gap-2">
                          <Lightbulb size={16} aria-hidden="true" className="mt-0.5 text-warning shrink-0" />
                          <div className="min-w-0 flex-1 space-y-1">
                            <button
                              type="button"
                              onClick={() => onEdit(idea)}
                              className="text-left text-sm font-semibold text-ink hover:text-primary-bright transition"
                            >
                              {idea.title}
                            </button>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-subtle">
                              <span>{refLabel || "Idea libre"}</span>
                              <span>·</span>
                              <span>
                                {formatDistanceToNow(new Date(idea.updated_at), {
                                  addSuffix: true,
                                  locale: es,
                                })}
                              </span>
                            </div>
                            {idea.source_journal_date && (
                              <Link
                                href={`/diario?date=${idea.source_journal_date}`}
                                className="inline-flex items-center gap-1 rounded-full border border-spiritual-line bg-spiritual-soft px-2 py-0.5 text-[11px] font-medium text-spiritual hover:brightness-110 transition"
                              >
                                <Feather size={11} aria-hidden="true" />
                                Del diario · {formatJournalDateShort(idea.source_journal_date)}
                              </Link>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => remove(idea)}
                            aria-label={`Eliminar idea ${idea.title}`}
                            className="inline-flex items-center justify-center min-h-11 min-w-11 -my-2 -mr-2 rounded-lg text-muted hover:bg-hover hover:text-danger-text transition"
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </div>
                        {idea.content.trim() && <NotesPreview text={idea.content} maxBlocks={4} />}
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => onEdit(idea)}
                            className="min-h-11 px-3 rounded-xl border border-line bg-surface-soft text-xs font-medium text-ink hover:bg-hover transition"
                          >
                            Desarrollar
                          </button>
                          {idea.book_key.trim() && (
                            <button
                              type="button"
                              onClick={() => onGoToPassage(idea)}
                              className="min-h-11 px-3 rounded-xl text-xs font-medium text-primary underline underline-offset-4 hover:text-primary-bright transition"
                            >
                              Ir al pasaje
                            </button>
                          )}
                        </div>
                      </GlassCard>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}
      {ideas.length > 0 && filtered.length === 0 && <EmptyHint>No hay ideas que coincidan.</EmptyHint>}
    </div>
  );
}
