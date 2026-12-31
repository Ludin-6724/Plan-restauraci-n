"use client";

import { useState } from "react";
import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Lightbulb,
  MessageSquareText,
  Pencil,
  Pin,
  Quote,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import type { BookNote, BookNoteKind } from "@/lib/types";
import { NotesPreview } from "@/components/editor/NotesPreview";
import { BOOK_NOTE_KIND_MAP } from "../constants";
import { formatNoteForCopy, resolveNoteKind } from "../utils/book-notes";

type Props = {
  note: BookNote;
  bookTitle: string;
  bookAuthor?: string;
  /** Optional book header link shown in cross-book AllNotesHub view. */
  showBookLink?: boolean;
  onOpenBook?: () => void;
  onEdit: (note: BookNote) => void;
  onTogglePin: (note: BookNote) => void;
  onDelete: (note: BookNote) => void;
};

const KIND_ICON: Record<BookNoteKind, typeof Bookmark> = {
  note: Bookmark,
  quote: Quote,
  insight: Lightbulb,
  action: Target,
  reflection: MessageSquareText,
};

function formatNoteDate(iso: string): string {
  try {
    return format(parseISO(iso), "d MMM yyyy · HH:mm", { locale: es });
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}

export function BookNoteCard({
  note,
  bookTitle,
  bookAuthor,
  showBookLink = false,
  onOpenBook,
  onEdit,
  onTogglePin,
  onDelete,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const kind = resolveNoteKind(note);
  const kindMeta = BOOK_NOTE_KIND_MAP[kind];
  const KindIcon = KIND_ICON[kind];
  const isQuote = kind === "quote";
  const lineCount = note.content.split("\n").filter((l) => l.trim()).length;
  const isLong = lineCount > 7 || note.content.length > 520;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatNoteForCopy(note, bookTitle, bookAuthor));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in insecure contexts; fail silently.
    }
  };

  return (
    <article
      className={`rounded-2xl border border-line border-l-4 ${kindMeta.cardAccentClass} bg-sunken px-3.5 sm:px-4 py-3 sm:py-3.5 space-y-2.5 min-w-0 max-w-full overflow-hidden transition-colors hover:border-line-strong`}
    >
      {/* Card eyebrow: kind pill, book link (optional), location, pin indicator */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${kindMeta.badgeClass}`}
          >
            <KindIcon size={11} aria-hidden="true" />
            {kindMeta.label}
          </span>
          {note.pinned && (
            <span className="inline-flex items-center gap-1 rounded-full border border-spiritual-line bg-spiritual-soft px-2 py-0.5 text-[11px] font-semibold text-spiritual">
              <Sparkles size={11} aria-hidden="true" />
              Destacada
            </span>
          )}
          {note.location?.trim() && (
            <span className="rounded-md bg-surface-soft border border-line px-2 py-0.5 text-[11px] text-muted tabular-nums">
              {note.location}
            </span>
          )}
          {showBookLink && onOpenBook && (
            <button
              type="button"
              onClick={onOpenBook}
              className="text-xs font-semibold text-primary-bright hover:underline truncate max-w-[14rem]"
            >
              {bookTitle}
            </button>
          )}
        </div>
        <time
          dateTime={note.created_at}
          className="text-[11px] text-subtle tabular-nums shrink-0"
        >
          {formatNoteDate(note.created_at)}
        </time>
      </div>

      {/* Optional structured title */}
      {note.title?.trim() && (
        <h4 className="text-base font-semibold text-ink leading-snug text-pretty break-words">
          {note.title}
        </h4>
      )}

      {/* Rich Markdown body with editorial quote treatment */}
      <div className={`min-w-0 break-words ${isQuote ? "font-serif" : ""}`}>
        <NotesPreview
          text={note.content}
          maxBlocks={isLong && !expanded ? 6 : undefined}
        />
      </div>

      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 min-h-9 text-xs font-medium text-primary-bright hover:underline"
        >
          {expanded ? (
            <>
              Ver menos <ChevronUp size={14} aria-hidden="true" />
            </>
          ) : (
            <>
              Leer nota completa <ChevronDown size={14} aria-hidden="true" />
            </>
          )}
        </button>
      )}

      {/* Action bar */}
      <div className="flex flex-wrap items-center justify-between gap-1 border-t border-line/70 pt-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onTogglePin(note)}
            aria-pressed={Boolean(note.pinned)}
            aria-label={note.pinned ? "Quitar de destacadas" : "Destacar nota"}
            className={`inline-flex items-center gap-1 min-h-11 px-2.5 rounded-lg text-xs font-medium transition-colors ${
              note.pinned
                ? "bg-spiritual-soft text-spiritual"
                : "text-subtle hover:bg-hover hover:text-ink"
            }`}
          >
            <Pin size={14} aria-hidden="true" />
            <span className="hidden sm:inline">{note.pinned ? "Destacada" : "Destacar"}</span>
          </button>
          <button
            type="button"
            onClick={() => onEdit(note)}
            aria-label="Editar nota"
            className="inline-flex items-center gap-1 min-h-11 px-2.5 rounded-lg text-xs font-medium text-subtle hover:bg-hover hover:text-ink transition-colors"
          >
            <Pencil size={14} aria-hidden="true" />
            <span className="hidden sm:inline">Editar</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label={copied ? "Nota copiada" : "Copiar nota"}
            className="inline-flex items-center gap-1 min-h-11 px-2.5 rounded-lg text-xs font-medium text-subtle hover:bg-hover hover:text-ink transition-colors"
          >
            {copied ? (
              <>
                <Check size={14} aria-hidden="true" className="text-success" />
                <span className="text-success">Copiada</span>
              </>
            ) : (
              <>
                <Copy size={14} aria-hidden="true" />
                <span className="hidden sm:inline">Copiar</span>
              </>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => onDelete(note)}
          aria-label="Eliminar nota"
          className="inline-flex items-center gap-1 min-h-11 px-2.5 rounded-lg text-xs font-medium text-danger-text hover:bg-danger-soft transition-colors"
        >
          <Trash2 size={14} aria-hidden="true" />
          <span className="hidden sm:inline">Borrar</span>
        </button>
      </div>
    </article>
  );
}
