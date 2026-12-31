"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import {
  Archive,
  Award,
  BookOpen,
  Lightbulb,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  Quote,
  RotateCcw,
  Search,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import type { Book, BookNote, BookNoteKind, ReadingLog } from "@/lib/types";
import { GlassCard } from "@/components/ui/Glass";
import { SaveBanner } from "@/components/ui/Archive";
import { NotesPreview } from "@/components/editor/NotesPreview";
import { BOOK_NOTE_KINDS, BOOK_STATUS_META } from "../constants";
import { resolveBookStatus } from "../utils/book-lifecycle";
import { filterBookNotes } from "../utils/book-notes";
import { BookNoteCard } from "./BookNoteCard";
import { BookProgressPanel } from "./BookProgressPanel";
import { BookSynthesisPanel } from "./BookSynthesisPanel";

type WorkspaceTab = "notas" | "avances" | "sintesis";

type Props = {
  book: Book;
  notes: BookNote[];
  logs: ReadingLog[];
  busy?: boolean;
  saveMsg?: string;
  onNewNote: (initialKind?: BookNoteKind) => void;
  onEditNote: (note: BookNote) => void;
  onTogglePinNote: (note: BookNote) => void;
  onDeleteNote: (note: BookNote) => void;
  onAddLog: (input: { book_id: string; date: string; progress_label: string; notes: string }) => void;
  onDeleteLog: (log: ReadingLog) => void;
  onSaveSynthesis: (markdown: string) => void;
  onOpenFinish: () => void;
  onArchiveBook: () => void;
  onReopenBook: () => void;
  onEditBook: () => void;
  onRequestDeleteBook: () => void;
};

function formatShortDate(iso?: string | null): string {
  if (!iso) return "";
  try {
    return format(parseISO(iso), "d MMM yyyy", { locale: es });
  } catch {
    return iso.slice(0, 10);
  }
}

export function BookWorkspace({
  book,
  notes,
  logs,
  busy,
  saveMsg,
  onNewNote,
  onEditNote,
  onTogglePinNote,
  onDeleteNote,
  onAddLog,
  onDeleteLog,
  onSaveSynthesis,
  onOpenFinish,
  onArchiveBook,
  onReopenBook,
  onEditBook,
  onRequestDeleteBook,
}: Props) {
  const [innerTab, setInnerTab] = useState<WorkspaceTab>("notas");
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<BookNoteKind | "all">("all");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const status = resolveBookStatus(book);
  const statusMeta = BOOK_STATUS_META[status];
  const pinnedCount = useMemo(() => notes.filter((n) => n.pinned).length, [notes]);
  const filteredNotes = useMemo(
    () => filterBookNotes(notes, { query, kind: kindFilter, pinnedOnly }),
    [notes, query, kindFilter, pinnedOnly]
  );

  const hasFilters = Boolean(query.trim()) || kindFilter !== "all" || pinnedOnly;

  return (
    <GlassCard className="space-y-4 sm:space-y-5 min-w-0 w-full max-w-full overflow-hidden">
      {/* Book header & lifecycle actions */}
      <div className="space-y-3 border-b border-line pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </span>
              {status === "finished" && book.finished_at ? (
                <span className="text-xs text-subtle tabular-nums">
                  Terminado el {formatShortDate(book.finished_at)}
                </span>
              ) : null}
              {status === "archived" && book.archived_at ? (
                <span className="text-xs text-subtle tabular-nums">
                  Archivado el {formatShortDate(book.archived_at)}
                </span>
              ) : null}
            </div>
            <h2 className="text-lg sm:text-2xl font-semibold tracking-tight text-ink text-balance break-words">
              {book.title}
            </h2>
            {book.author ? <p className="text-sm text-muted break-words">{book.author}</p> : null}
          </div>

          {/* Overflow menu: Edit & Protected Delete */}
          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              aria-label={`Más acciones para ${book.title}`}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              onClick={() => setMenuOpen((v) => !v)}
              className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-xl border border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink transition-colors"
            >
              <MoreHorizontal size={18} aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-52 rounded-2xl border border-line bg-surface-raised p-1.5 shadow-xl z-20 space-y-0.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onEditBook();
                  }}
                  className="w-full flex items-center gap-2 min-h-11 px-3 rounded-xl text-left text-sm text-ink hover:bg-hover transition-colors"
                >
                  <Pencil size={15} aria-hidden="true" className="text-muted" />
                  Editar título o autor
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onRequestDeleteBook();
                  }}
                  className="w-full flex items-center gap-2 min-h-11 px-3 rounded-xl text-left text-sm text-danger-text hover:bg-danger-soft transition-colors"
                >
                  <Trash2 size={15} aria-hidden="true" />
                  Eliminar libro…
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Direct lifecycle controls */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          {status === "reading" && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={onOpenFinish}
                className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 sm:px-3.5 rounded-xl border border-spiritual-line bg-spiritual-soft text-xs font-semibold text-spiritual hover:brightness-110 transition-colors disabled:opacity-50"
              >
                <Award size={15} className="shrink-0" aria-hidden="true" />
                <span className="truncate">Terminado</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onArchiveBook}
                className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 sm:px-3.5 rounded-xl border border-line bg-surface-soft text-xs font-medium text-muted hover:bg-hover hover:text-ink transition-colors disabled:opacity-50"
              >
                <Archive size={15} className="shrink-0" aria-hidden="true" />
                <span className="truncate">Archivar</span>
              </button>
            </>
          )}

          {status === "finished" && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={onReopenBook}
                className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 sm:px-3.5 rounded-xl border border-primary/40 bg-primary/15 text-xs font-semibold text-primary-bright hover:bg-primary/20 transition-colors disabled:opacity-50"
              >
                <RotateCcw size={15} className="shrink-0" aria-hidden="true" />
                <span className="truncate">Volver a leer</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onArchiveBook}
                className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 sm:px-3.5 rounded-xl border border-line bg-surface-soft text-xs font-medium text-muted hover:bg-hover hover:text-ink transition-colors disabled:opacity-50"
              >
                <Archive size={15} className="shrink-0" aria-hidden="true" />
                <span className="truncate">Archivar</span>
              </button>
            </>
          )}

          {status === "archived" && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={onReopenBook}
                className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 sm:px-3.5 rounded-xl border border-primary/40 bg-primary/15 text-xs font-semibold text-primary-bright hover:bg-primary/20 transition-colors disabled:opacity-50"
              >
                <BookOpen size={15} className="shrink-0" aria-hidden="true" />
                <span className="truncate">Retomar</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onOpenFinish}
                className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 sm:px-3.5 rounded-xl border border-spiritual-line bg-spiritual-soft text-xs font-semibold text-spiritual hover:brightness-110 transition-colors disabled:opacity-50"
              >
                <Award size={15} className="shrink-0" aria-hidden="true" />
                <span className="truncate">Terminado</span>
              </button>
            </>
          )}
        </div>

        {/* Inner workspace tabs */}
        <div
          role="tablist"
          aria-label="Secciones del libro"
          className="grid grid-cols-3 sm:flex sm:flex-wrap gap-1.5 pt-1"
        >
          {(
            [
              { key: "notas", label: "Notas", count: notes.length },
              { key: "avances", label: "Avances", count: logs.length },
              { key: "sintesis", label: "Síntesis", count: book.notes?.trim() ? 1 : 0 },
            ] as const
          ).map((t) => {
            const active = innerTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setInnerTab(t.key)}
                className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 min-h-11 min-w-0 px-2 sm:px-3.5 rounded-xl border text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary text-on-primary font-semibold"
                    : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
                }`}
              >
                <span className="truncate">{t.label}</span>
                {t.key !== "sintesis" ? (
                  <span
                    className={`tabular-nums rounded-full px-1.5 py-0.5 text-[10px] ${
                      active ? "bg-on-primary-soft text-on-primary" : "bg-sunken text-subtle"
                    }`}
                  >
                    {t.count}
                  </span>
                ) : t.count > 0 ? (
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      active ? "bg-on-primary" : "bg-spiritual"
                    }`}
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <SaveBanner msg={saveMsg} busy={busy} />

      {/* TAB 1: NOTES */}
      {innerTab === "notas" && (
        <div className="space-y-4">
          {/* Show closing synthesis callout at top of finished books */}
          {status === "finished" && book.notes?.trim() && (
            <div className="rounded-2xl border border-spiritual-line bg-spiritual-soft/60 px-4 py-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-spiritual">
                  <Sparkles size={13} aria-hidden="true" />
                  Síntesis del libro
                </span>
                <button
                  type="button"
                  onClick={() => setInnerTab("sintesis")}
                  className="text-xs font-medium text-spiritual underline underline-offset-4 hover:opacity-85"
                >
                  Editar
                </button>
              </div>
              <NotesPreview text={book.notes} maxBlocks={4} />
            </div>
          )}

          {/* Zero-friction quick-capture launcher */}
          <div className="rounded-2xl border border-primary/35 bg-surface-soft p-3 sm:p-3.5 space-y-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onNewNote("note")}
              className="w-full min-h-12 flex items-center justify-between gap-2.5 rounded-xl border border-line bg-sunken px-3 sm:px-3.5 py-2.5 text-left text-xs sm:text-sm text-muted hover:border-primary/50 hover:text-ink transition-colors min-w-0"
            >
              <span className="truncate min-w-0 flex-1">
                Escribe una cita, idea o reflexión…
              </span>
              <span className="inline-flex items-center gap-1 shrink-0 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-on-primary">
                <Plus size={14} aria-hidden="true" />
                <span>Nueva nota</span>
              </span>
            </button>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none sm:flex-wrap sm:overflow-visible">
              <span className="text-[11px] text-subtle mr-0.5 shrink-0 hidden sm:inline">Atajos rápidos:</span>
              <button
                type="button"
                onClick={() => onNewNote("quote")}
                className="shrink-0 inline-flex items-center gap-1 min-h-9 px-2.5 rounded-lg border border-spiritual-line bg-spiritual-soft text-xs font-medium text-spiritual hover:brightness-110 transition-colors"
              >
                <Quote size={12} aria-hidden="true" />
                Cita
              </button>
              <button
                type="button"
                onClick={() => onNewNote("insight")}
                className="shrink-0 inline-flex items-center gap-1 min-h-9 px-2.5 rounded-lg border border-info-line bg-info-soft text-xs font-medium text-info hover:brightness-110 transition-colors"
              >
                <Lightbulb size={12} aria-hidden="true" />
                Idea clave
              </button>
              <button
                type="button"
                onClick={() => onNewNote("action")}
                className="shrink-0 inline-flex items-center gap-1 min-h-9 px-2.5 rounded-lg border border-success-line bg-success-soft text-xs font-medium text-success hover:brightness-110 transition-colors"
              >
                <Target size={12} aria-hidden="true" />
                Aplicación
              </button>
            </div>
          </div>

          {/* Search & filter controls (only when the book has notes) */}
          {notes.length > 0 && (
            <div className="space-y-2 min-w-0">
              <label className="relative block">
                <span className="sr-only">Buscar notas en este libro</span>
                <Search
                  size={15}
                  aria-hidden="true"
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
                />
                <input
                  type="search"
                  name="search_book_notes"
                  autoComplete="off"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar por título, palabra o capítulo…"
                  className="input-field !pl-9 text-base sm:text-sm"
                />
              </label>

              <div
                className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none sm:flex-wrap sm:overflow-visible sm:pb-0"
                role="group"
                aria-label="Filtrar notas"
              >
                <button
                  type="button"
                  aria-pressed={kindFilter === "all" && !pinnedOnly}
                  onClick={() => {
                    setKindFilter("all");
                    setPinnedOnly(false);
                  }}
                  className={`shrink-0 min-h-9 px-2.5 rounded-lg border text-xs font-medium transition-colors ${
                    kindFilter === "all" && !pinnedOnly
                      ? "border-primary bg-primary text-on-primary font-semibold"
                      : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
                  }`}
                >
                  Todas (<span className="tabular-nums">{notes.length}</span>)
                </button>
                {pinnedCount > 0 && (
                  <button
                    type="button"
                    aria-pressed={pinnedOnly}
                    onClick={() => setPinnedOnly((v) => !v)}
                    className={`shrink-0 inline-flex items-center gap-1 min-h-9 px-2.5 rounded-lg border text-xs font-medium transition-colors ${
                      pinnedOnly
                        ? "border-spiritual-line bg-spiritual-soft text-spiritual font-semibold"
                        : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
                    }`}
                  >
                    <Pin size={12} aria-hidden="true" />
                    Destacadas (<span className="tabular-nums">{pinnedCount}</span>)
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
                      className={`shrink-0 min-h-9 px-2.5 rounded-lg border text-xs font-medium transition-colors ${
                        active
                          ? "border-primary bg-primary text-on-primary font-semibold"
                          : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
                      }`}
                    >
                      {k.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Notes list */}
          {notes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line py-8 px-4 text-center space-y-2">
              <p className="text-sm font-medium text-ink">
                Tu cuaderno de «{book.title}» está listo
              </p>
              <p className="text-xs text-subtle max-w-md mx-auto leading-relaxed">
                Guarda citas textuales, ideas clave o pasos concretos. Puedes usar encabezados,
                viñetas y plantillas de lectura.
              </p>
            </div>
          ) : filteredNotes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line py-6 px-4 text-center space-y-2">
              <p className="text-sm text-muted">No hay notas que coincidan con ese filtro.</p>
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setKindFilter("all");
                    setPinnedOnly(false);
                  }}
                  className="text-xs font-medium text-primary-bright underline underline-offset-4"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          ) : (
            <ul className="space-y-3">
              {filteredNotes.map((note) => (
                <li key={note.id}>
                  <BookNoteCard
                    note={note}
                    bookTitle={book.title}
                    bookAuthor={book.author}
                    onEdit={onEditNote}
                    onTogglePin={onTogglePinNote}
                    onDelete={onDeleteNote}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* TAB 2: READING PROGRESS */}
      {innerTab === "avances" && (
        <BookProgressPanel
          key={book.id}
          bookId={book.id}
          logs={logs}
          busy={busy}
          onAddLog={onAddLog}
          onDeleteLog={onDeleteLog}
        />
      )}

      {/* TAB 3: LIVING SYNTHESIS */}
      {innerTab === "sintesis" && (
        <BookSynthesisPanel
          key={book.id}
          book={book}
          busy={busy}
          onSaveSynthesis={onSaveSynthesis}
        />
      )}
    </GlassCard>
  );
}
