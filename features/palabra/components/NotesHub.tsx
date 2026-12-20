"use client";

import { useMemo, useState } from "react";
import { ArrowRight, MessageSquare, Search } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import { useData } from "@/lib/data-context";
import { EmptyHint, GlassCard } from "@/components/ui/Glass";
import { highlightClass } from "../constants";
import { buildChapterIndex, filterChapterIndex, type NotesFilter } from "../utils/notes-index";
import { NotesPreview } from "./NotesPreview";

type Props = {
  onOpenChapter: (bookKey: string, chapter: number) => void;
};

const FILTERS: { key: NotesFilter; label: string }[] = [
  { key: "all", label: "Todo" },
  { key: "notes", label: "Con notas" },
  { key: "highlights", label: "Subrayados" },
  { key: "comments", label: "Comentarios" },
];

function relative(iso: string): string {
  if (!iso) return "";
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true, locale: es });
  } catch {
    return "";
  }
}

export function NotesHub({ onOpenChapter }: Props) {
  const { data } = useData();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<NotesFilter>("all");

  const index = useMemo(
    () => buildChapterIndex(data.study_notes || [], data.verse_marks || []),
    [data.study_notes, data.verse_marks]
  );
  const results = useMemo(() => filterChapterIndex(index, query, filter), [index, query, filter]);

  const totals = useMemo(
    () => ({
      chapters: index.length,
      notes: index.filter((e) => e.note).length,
      comments: index.reduce((acc, e) => acc + e.marks.filter((m) => m.comment.trim()).length, 0),
    }),
    [index]
  );

  return (
    <div className="space-y-4">
      <GlassCard className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Mis notas de estudio</h2>
          <p className="text-xs text-muted">
            {totals.chapters} capítulos · {totals.notes} con notas · {totals.comments} comentarios
          </p>
        </div>
        <label className="relative block">
          <span className="sr-only">Buscar en mis notas</span>
          <Search size={16} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
          <input
            type="search"
            className="input-field !pl-9"
            placeholder="Buscar por libro, palabra o comentario…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar notas">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={`min-h-11 px-3 rounded-xl border text-sm transition ${
                filter === f.key
                  ? "border-primary bg-primary text-on-primary font-semibold"
                  : "border-line bg-surface-soft text-ink hover:bg-hover"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </GlassCard>

      {index.length === 0 ? (
        <EmptyHint>
          Aún no tienes notas. Ve a “Estudiar”, toca un versículo para subrayarlo o escribe en “Mis notas”.
        </EmptyHint>
      ) : results.length === 0 ? (
        <EmptyHint>No hay resultados para esa búsqueda.</EmptyHint>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {results.map((entry) => {
            const comments = entry.marks.filter((m) => m.comment.trim());
            const highlights = entry.marks.filter((m) => m.color).length;
            return (
              <li key={`${entry.bookKey}:${entry.chapter}`}>
                <GlassCard className="h-full space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-ink">
                        {entry.bookName} {entry.chapter}
                      </h3>
                      <p className="text-[11px] text-subtle">
                        {relative(entry.updatedAt)}
                        {highlights > 0 && ` · ${highlights} subrayado${highlights === 1 ? "" : "s"}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenChapter(entry.bookKey, entry.chapter)}
                      className="inline-flex items-center gap-1 min-h-11 px-3 rounded-xl border border-line bg-surface-soft text-xs font-medium text-ink hover:bg-hover transition shrink-0"
                    >
                      Abrir
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  </div>

                  {entry.note && <NotesPreview text={entry.note.content} maxBlocks={5} />}

                  {comments.length > 0 && (
                    <ul className="space-y-1.5 border-t border-line pt-2.5">
                      {comments.slice(0, 4).map((m) => (
                        <li key={m.id} className="flex items-start gap-2 text-sm text-ink">
                          <span
                            className={`mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-semibold ${
                              m.color ? highlightClass(m.color) : "bg-surface-soft"
                            }`}
                          >
                            <MessageSquare size={11} aria-hidden="true" />
                            v. {m.verse}
                          </span>
                          <span className="leading-snug">{m.comment}</span>
                        </li>
                      ))}
                      {comments.length > 4 && (
                        <li className="text-xs text-subtle">+{comments.length - 4} comentarios más</li>
                      )}
                    </ul>
                  )}
                </GlassCard>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
