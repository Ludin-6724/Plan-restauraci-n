"use client";

import { AlertTriangle, Archive, Trash2 } from "lucide-react";
import type { Book } from "@/lib/types";
import { SecondaryButton } from "@/components/ui/Glass";
import { SlideSheet } from "@/components/ui/SlideSheet";
import { resolveBookStatus } from "../utils/book-lifecycle";

type Props = {
  book: Book;
  noteCount: number;
  logCount: number;
  busy?: boolean;
  onArchiveInstead: () => void;
  onConfirmDelete: () => void;
  onClose: () => void;
};

/** Confirmation sheet protecting against accidental cascade deletion of a book and its notes. */
export function DeleteBookConfirmSheet({
  book,
  noteCount,
  logCount,
  busy,
  onArchiveInstead,
  onConfirmDelete,
  onClose,
}: Props) {
  const status = resolveBookStatus(book);
  const canArchive = status !== "archived";

  return (
    <SlideSheet
      open
      title="Eliminar libro definitivamente"
      subtitle={book.title}
      onClose={onClose}
    >
      <div className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3.5 space-y-2">
        <div className="flex items-center gap-2 text-danger-text">
          <AlertTriangle size={18} aria-hidden="true" />
          <p className="text-sm font-semibold">Esta acción borra el libro y todo su historial</p>
        </div>
        <p className="text-sm text-ink leading-relaxed">
          Al eliminar <strong>«{book.title}»</strong> se borrarán también{" "}
          <strong className="tabular-nums">
            {noteCount} nota{noteCount === 1 ? "" : "s"}
          </strong>{" "}
          y{" "}
          <strong className="tabular-nums">
            {logCount} avance{logCount === 1 ? "" : "s"} de lectura
          </strong>
          .
        </p>
      </div>

      {canArchive && (
        <div className="rounded-xl border border-line bg-surface-soft px-4 py-3 space-y-2">
          <p className="text-xs text-muted leading-relaxed">
            Si solo terminaste de leerlo o quieres despejar tu lista actual sin perder tus notas,
            archívalo en lugar de eliminarlo.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              onArchiveInstead();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 min-h-11 px-3.5 rounded-xl border border-primary/40 bg-primary/15 text-sm font-semibold text-primary-bright hover:bg-primary/20 transition-colors"
          >
            <Archive size={16} aria-hidden="true" />
            Archivar en su lugar
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            onConfirmDelete();
            onClose();
          }}
          className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-xl border border-danger-line bg-danger-solid text-on-solid text-sm font-semibold hover:brightness-110 transition-colors disabled:opacity-50"
        >
          <Trash2 size={15} aria-hidden="true" />
          {busy ? "Eliminando…" : "Eliminar definitivamente"}
        </button>
        <SecondaryButton onClick={onClose} className="min-h-11">
          Cancelar
        </SecondaryButton>
      </div>
    </SlideSheet>
  );
}
