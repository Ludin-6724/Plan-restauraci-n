"use client";

import { useState } from "react";
import { Award } from "lucide-react";
import type { Book } from "@/lib/types";
import { todayISO } from "@/lib/plan-calendar";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { SlideSheet } from "@/components/ui/SlideSheet";
import { LiveNotesEditor } from "@/components/editor/LiveNotesEditor";

type Props = {
  book: Book;
  noteCount: number;
  busy?: boolean;
  onConfirm: (payload: { finishedAtIso: string; closingNotes: string }) => void;
  onClose: () => void;
};

/** Closing ritual sheet when marking a book as finished. */
export function BookFinishSheet({ book, noteCount, busy, onConfirm, onClose }: Props) {
  const initialDate = book.finished_at ? book.finished_at.slice(0, 10) : todayISO();
  const [dateStr, setDateStr] = useState(initialDate);
  const [closingNotes, setClosingNotes] = useState(book.notes ?? "");

  const handleConfirm = () => {
    if (busy) return;
    const finishedAtIso = dateStr
      ? new Date(`${dateStr}T12:00:00`).toISOString()
      : new Date().toISOString();
    onConfirm({ finishedAtIso, closingNotes: closingNotes.trim() });
    onClose();
  };

  return (
    <SlideSheet
      open
      title="Dar libro por terminado"
      subtitle={book.title}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <PrimaryButton onClick={handleConfirm} disabled={busy} className="min-h-11">
            <Award size={16} aria-hidden="true" />
            {busy ? "Guardando…" : "Confirmar terminado"}
          </PrimaryButton>
          <SecondaryButton onClick={onClose} className="min-h-11">
            Cancelar
          </SecondaryButton>
        </div>
      }
    >
      <div className="rounded-xl border border-spiritual-line bg-spiritual-soft px-3.5 py-3 space-y-1">
        <p className="text-sm font-semibold text-spiritual">
          Cierre de lectura
        </p>
        <p className="text-xs text-ink leading-relaxed">
          Este libro pasará a tu estantería de <strong>Terminados</strong> conservando intactas
          sus <span className="tabular-nums">{noteCount}</span> nota{noteCount === 1 ? "" : "s"} y
          avances. Podrás releerlo o reactivarlo cuando quieras.
        </p>
      </div>

      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">Fecha de finalización</span>
        <input
          type="date"
          name="finished_date"
          value={dateStr}
          onChange={(e) => setDateStr(e.target.value)}
          className="input-field w-full sm:max-w-[14rem] text-base sm:text-sm tabular-nums"
        />
      </label>

      <div className="space-y-1.5">
        <span className="text-xs font-medium text-muted">
          Síntesis final: ¿qué te dejó este libro? (opcional)
        </span>
        <LiveNotesEditor
          value={closingNotes}
          docKey={`finish-${book.id}`}
          minHeightClass="min-h-[24vh]"
          ariaLabel="Síntesis final del libro"
          placeholder="Idea central que te llevas, cambio que produjo o por qué valió la pena leerlo…"
          onSubmitShortcut={handleConfirm}
          onChange={setClosingNotes}
        />
      </div>
    </SlideSheet>
  );
}
