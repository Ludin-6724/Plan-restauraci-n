"use client";

import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import { Archive, BookCheck, BookOpen, Plus } from "lucide-react";
import type { Book, BookStatus, ReadingLog } from "@/lib/types";
import { GlassCard } from "@/components/ui/Glass";
import { BOOK_STATUS_META, BOOK_STATUS_ORDER } from "../constants";

type Props = {
  books: Book[];
  statusFilter: BookStatus;
  counts: Record<BookStatus, number>;
  activeBookId: string | null;
  noteCounts: Map<string, number>;
  latestProgress: Map<string, ReadingLog>;
  onSelectStatus: (status: BookStatus) => void;
  onSelectBook: (bookId: string) => void;
  onNewBook: () => void;
};

const STATUS_ICON: Record<BookStatus, typeof BookOpen> = {
  reading: BookOpen,
  finished: BookCheck,
  archived: Archive,
};

function shortDate(iso?: string | null): string {
  if (!iso) return "";
  try {
    return format(parseISO(iso), "d MMM yyyy", { locale: es });
  } catch {
    return iso.slice(0, 10);
  }
}

export function BookShelf({
  books,
  statusFilter,
  counts,
  activeBookId,
  noteCounts,
  latestProgress,
  onSelectStatus,
  onSelectBook,
  onNewBook,
}: Props) {
  const meta = BOOK_STATUS_META[statusFilter];

  return (
    <GlassCard className="space-y-3 min-w-0 w-full max-w-full overflow-hidden lg:sticky lg:top-20">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Estantería</h2>
        <button
          type="button"
          onClick={onNewBook}
          className="inline-flex items-center gap-1 min-h-9 px-2.5 rounded-lg border border-line bg-surface-soft text-xs font-medium text-ink hover:bg-hover transition-colors"
        >
          <Plus size={14} aria-hidden="true" />
          Nuevo
        </button>
      </div>

      {/* Lifecycle status segmented tabs */}
      <div
        role="tablist"
        aria-label="Filtrar libros por estado"
        className="grid grid-cols-3 gap-1.5"
      >
        {BOOK_STATUS_ORDER.map((status) => {
          const item = BOOK_STATUS_META[status];
          const Icon = STATUS_ICON[status];
          const selected = statusFilter === status;
          const count = counts[status];
          return (
            <button
              key={status}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onSelectStatus(status)}
              className={`min-h-11 min-w-0 px-1.5 sm:px-2 py-1.5 rounded-xl border text-[11px] sm:text-xs font-medium transition-colors flex flex-col items-center justify-center gap-0.5 ${
                selected
                  ? "border-primary bg-primary text-on-primary font-semibold"
                  : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
              }`}
            >
              <span className="inline-flex items-center gap-1 min-w-0 max-w-full">
                <Icon size={12} className="shrink-0" aria-hidden="true" />
                <span className="truncate">{item.pluralLabel}</span>
              </span>
              <span
                className={`text-[10px] tabular-nums ${
                  selected ? "text-on-primary opacity-90" : "text-subtle"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Book list: horizontal scroll on mobile, vertical shelf on desktop */}
      {books.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-sunken px-3.5 py-5 text-center space-y-2">
          <p className="text-sm font-medium text-ink">{meta.emptyTitle}</p>
          <p className="text-xs text-subtle leading-relaxed">{meta.emptyHint}</p>
          {statusFilter === "reading" && (
            <button
              type="button"
              onClick={onNewBook}
              className="mt-1 inline-flex items-center gap-1.5 min-h-11 px-3.5 rounded-xl border border-primary/40 bg-primary/15 text-xs font-semibold text-primary-bright hover:bg-primary/20 transition-colors"
            >
              <Plus size={14} aria-hidden="true" />
              Agregar libro
            </button>
          )}
        </div>
      ) : (
        <ul
          aria-label={`Libros en ${meta.pluralLabel}`}
          className="flex gap-2 w-full max-w-full min-w-0 overflow-x-auto pb-1 scrollbar-none lg:flex-col lg:overflow-x-visible lg:overflow-y-auto lg:max-h-[calc(100vh-19rem)] lg:overscroll-contain lg:pb-0"
        >
          {books.map((book) => {
            const active = book.id === activeBookId;
            const n = noteCounts.get(book.id) ?? 0;
            const latest = latestProgress.get(book.id);
            const dateBadge =
              statusFilter === "finished" && book.finished_at
                ? `Terminado · ${shortDate(book.finished_at)}`
                : statusFilter === "archived" && book.archived_at
                  ? `Archivado · ${shortDate(book.archived_at)}`
                  : latest?.progress_label
                    ? latest.progress_label
                    : null;

            return (
              <li key={book.id} className="shrink-0 w-[min(220px,78vw)] lg:w-full">
                <button
                  type="button"
                  onClick={() => onSelectBook(book.id)}
                  aria-current={active ? "true" : undefined}
                  className={`w-full min-h-11 text-left rounded-xl border border-l-4 px-3 py-2.5 transition-colors space-y-1 ${
                    active
                      ? "border-primary border-l-primary bg-primary/15 text-ink"
                      : `border-line ${meta.spineClass} bg-surface-soft text-ink hover:bg-hover hover:border-line-strong`
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <p className="text-sm font-semibold leading-snug truncate min-w-0">
                      {book.title}
                    </p>
                    <span
                      className={`shrink-0 text-[11px] font-medium tabular-nums px-1.5 py-0.5 rounded-md ${
                        active
                          ? "bg-primary text-on-primary"
                          : "bg-sunken text-subtle"
                      }`}
                    >
                      {n}
                    </span>
                  </div>
                  {book.author ? (
                    <p className="text-xs text-muted truncate">{book.author}</p>
                  ) : null}
                  {dateBadge ? (
                    <p className="text-[11px] text-subtle truncate tabular-nums">
                      {dateBadge}
                    </p>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </GlassCard>
  );
}
