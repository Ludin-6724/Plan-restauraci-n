"use client";

import { useRef } from "react";
import { X } from "lucide-react";
import { NT_BOOKS, type NTBook } from "@/lib/seeds/nt-books";
import type { ChapterStatus } from "../utils/notes-index";

type Props = {
  book: NTBook;
  chapter: number;
  status: Map<number, ChapterStatus>;
  onSelectChapter: (chapter: number) => void;
  onSelectBook: (bookKey: string) => void;
  onClose: () => void;
};

export function BookChapterPicker({ book, chapter, status, onSelectChapter, onSelectBook, onClose }: Props) {
  const bodyRef = useRef<HTMLDivElement | null>(null);

  return (
    <div
      id="bible-book-chapter-picker"
      role="region"
      aria-label="Selector de libro y capítulo"
      className="rounded-2xl border border-line bg-surface-raised shadow-xl overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-line">
        <div>
          <p className="text-sm font-semibold text-ink">
            {book.name} · {book.chapters} capítulo{book.chapters === 1 ? "" : "s"}
          </p>
          <p className="text-xs text-muted">Nuevo Testamento · {NT_BOOKS.length} libros disponibles</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar selector"
          className="inline-flex items-center justify-center min-h-11 min-w-11 -mr-1 rounded-xl text-muted hover:bg-hover hover:text-ink transition"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div ref={bodyRef} className="max-h-[min(65vh,32rem)] overflow-y-auto overscroll-contain p-4 space-y-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Capítulos de {book.name}</p>
            <p className="flex items-center gap-3 text-[11px] text-subtle">
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-primary-bright" aria-hidden="true" /> Notas
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden="true" /> Subrayados
              </span>
            </p>
          </div>
          <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-1.5">
            {Array.from({ length: book.chapters }, (_, i) => i + 1).map((c) => {
              const active = chapter === c;
              const s = status.get(c);
              const labelParts = [`Capítulo ${c}`];
              if (s?.hasNote) labelParts.push("con notas");
              if (s?.hasMarks) labelParts.push("con subrayados");
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => onSelectChapter(c)}
                  aria-pressed={active}
                  aria-label={labelParts.join(", ")}
                  className={`relative min-h-11 min-w-11 rounded-xl border text-sm transition ${
                    active
                      ? "border-primary bg-primary text-on-primary font-semibold shadow-sm"
                      : "border-line bg-surface-soft text-ink hover:bg-hover"
                  }`}
                >
                  {c}
                  {(s?.hasNote || s?.hasMarks) && (
                    <span className="absolute bottom-1 left-1/2 -translate-x-1/2 flex gap-0.5" aria-hidden="true">
                      {s?.hasNote && <span className="h-1.5 w-1.5 rounded-full bg-primary-bright" />}
                      {s?.hasMarks && <span className="h-1.5 w-1.5 rounded-full bg-warning" />}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2 border-t border-line pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Libros del Nuevo Testamento</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
            {NT_BOOKS.map((b) => {
              const active = book.key === b.key;
              return (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => {
                    onSelectBook(b.key);
                    bodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  aria-pressed={active}
                  className={`min-h-11 px-3 rounded-xl border text-sm text-left transition truncate ${
                    active
                      ? "border-primary bg-primary text-on-primary font-semibold"
                      : "border-line bg-surface-soft text-ink hover:bg-hover"
                  }`}
                >
                  {b.name}
                </button>
              );
            })}
          </div>
        </div>

        <p className="text-xs text-muted border-t border-line pt-3">
          Antiguo Testamento: todavía no está disponible como biblioteca completa. El plan semanal incluye los
          Salmos 23, 91 y 51.
        </p>
      </div>
    </div>
  );
}
