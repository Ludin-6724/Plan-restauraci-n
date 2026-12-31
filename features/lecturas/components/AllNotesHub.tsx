"use client";

import { useMemo, useState } from "react";
import { Pin, Search } from "lucide-react";
import type { Book, BookNote, BookNoteKind } from "@/lib/types";
import { EmptyHint, GlassCard } from "@/components/ui/Glass";
import { BOOK_NOTE_KINDS } from "../constants";
import { filterBookNotes } from "../utils/book-notes";
import { BookNoteCard } from "./BookNoteCard";

type Props = {
  books: Book[];
  notes: BookNote[];
  onOpenBook: (bookId: string) => void;
  onEditNote: (note: BookNote) => void;
  onTogglePinNote: (note: BookNote) => void;
  onDeleteNote: (note: BookNote) => void;
};

/** Unified cross-book search & filter hub (replaces the duplicated scroll box). */
export function AllNotesHub({
  books,
  notes,
  onOpenBook,
  onEditNote,
  onTogglePinNote,
  onDeleteNote,
}: Props) {
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<BookNoteKind | "all">("all");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [bookFilter, setBookFilter] = useState<string>("all");

  const booksById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const bookTitlesById = useMemo(
    () => new Map(books.map((b) => [b.id, b.title])),
    [books]
  );

  const results = useMemo(
    () =>
      filterBookNotes(
        notes,
        { query, kind: kindFilter, pinnedOnly, bookId: bookFilter },
        bookTitlesById
      ),
    [notes, query, kindFilter, pinnedOnly, bookFilter, bookTitlesById]
  );

  const pinnedTotal = useMemo(() => notes.filter((n) => n.pinned).length, [notes]);

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      <GlassCard className="space-y-3 min-w-0 max-w-full overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Todas las notas de lectura</h2>
          <p className="text-xs text-muted tabular-nums">
            {results.length} de {notes.length} nota{notes.length === 1 ? "" : "s"} ·{" "}
            {books.length} libro{books.length === 1 ? "" : "s"}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 min-w-0">
          <label className="relative block sm:col-span-2 min-w-0">
            <span className="sr-only">Buscar en todas las notas de lectura</span>
            <Search
              size={15}
              aria-hidden="true"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
            />
            <input
              type="search"
              name="search_all_book_notes"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por libro, título, cita o palabra…"
              className="input-field !pl-9 text-base sm:text-sm"
            />
          </label>

          <label className="block min-w-0">
            <span className="sr-only">Filtrar por libro</span>
            <select
              name="filter_book_id"
              value={bookFilter}
              onChange={(e) => setBookFilter(e.target.value)}
              className="input-field text-base sm:text-sm bg-surface-1 text-ink"
            >
              <option value="all">Todos los libros</option>
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none sm:flex-wrap sm:overflow-visible sm:pb-0"
          role="group"
          aria-label="Filtrar por tipo"
        >
          <button
            type="button"
            aria-pressed={kindFilter === "all" && !pinnedOnly}
            onClick={() => {
              setKindFilter("all");
              setPinnedOnly(false);
            }}
            className={`shrink-0 min-h-10 px-3 rounded-xl border text-xs font-medium transition-colors ${
              kindFilter === "all" && !pinnedOnly
                ? "border-primary bg-primary text-on-primary font-semibold"
                : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
            }`}
          >
            Todas
          </button>
          {pinnedTotal > 0 && (
            <button
              type="button"
              aria-pressed={pinnedOnly}
              onClick={() => setPinnedOnly((v) => !v)}
              className={`shrink-0 inline-flex items-center gap-1 min-h-10 px-3 rounded-xl border text-xs font-medium transition-colors ${
                pinnedOnly
                  ? "border-spiritual-line bg-spiritual-soft text-spiritual font-semibold"
                  : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
              }`}
            >
              <Pin size={12} aria-hidden="true" />
              Destacadas (<span className="tabular-nums">{pinnedTotal}</span>)
            </button>
          )}
          {BOOK_NOTE_KINDS.map((k) => {
            const active = kindFilter === k.key;
            return (
              <button
                key={k.key}
                type="button"
                aria-pressed={active}
                onClick={() => setKindFilter(active ? "all" : k.key)}
                className={`shrink-0 min-h-10 px-3 rounded-xl border text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary text-on-primary font-semibold"
                    : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
                }`}
              >
                {k.label}
              </button>
            );
          })}
        </div>
      </GlassCard>

      {notes.length === 0 ? (
        <EmptyHint>
          Aún no has guardado notas de lectura. Abre un libro en tu Biblioteca y crea tu primera
          ficha.
        </EmptyHint>
      ) : results.length === 0 ? (
        <EmptyHint>No hay notas que coincidan con esa búsqueda o filtro.</EmptyHint>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 min-w-0">
          {results.map((note) => {
            const book = booksById.get(note.book_id);
            return (
              <li key={note.id} className="min-w-0">
                <BookNoteCard
                  note={note}
                  bookTitle={book?.title ?? "Libro"}
                  bookAuthor={book?.author}
                  showBookLink
                  onOpenBook={() => onOpenBook(note.book_id)}
                  onEdit={onEditNote}
                  onTogglePin={onTogglePinNote}
                  onDelete={onDeleteNote}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
