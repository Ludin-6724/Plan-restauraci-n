"use client";

import { useCallback, useState } from "react";
import { FileText } from "lucide-react";
import type { Book } from "@/lib/types";
import { PrimaryButton } from "@/components/ui/Glass";
import { LiveNotesEditor } from "@/components/editor/LiveNotesEditor";

type Props = {
  book: Book;
  busy?: boolean;
  onSaveSynthesis: (markdown: string) => void;
};

/** Living book-level summary backed by `book.notes`. Mount with `key={book.id}`. */
export function BookSynthesisPanel({ book, busy, onSaveSynthesis }: Props) {
  const [draft, setDraft] = useState(book.notes ?? "");
  const isDirty = draft.trim() !== (book.notes ?? "").trim();

  const handleSave = useCallback(() => {
    if (busy || !isDirty) return;
    onSaveSynthesis(draft.trim());
  }, [busy, draft, isDirty, onSaveSynthesis]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-ink">
          <FileText size={16} className="text-primary-bright" aria-hidden="true" />
          <h3 className="text-sm font-semibold">Síntesis general del libro</h3>
        </div>
        <span className="text-xs text-subtle" aria-live="polite">
          {isDirty ? "Cambios sin guardar" : book.notes?.trim() ? "Guardada" : "Sin síntesis aún"}
        </span>
      </div>

      <p className="text-xs text-muted leading-relaxed">
        Destila aquí la tesis principal, las 3 ideas que quieres recordar de por vida o cómo este
        libro transformó tu manera de pensar.
      </p>

      <LiveNotesEditor
        value={draft}
        docKey={`synthesis-${book.id}`}
        minHeightClass="min-h-[32vh]"
        ariaLabel={`Síntesis general de ${book.title}`}
        placeholder="## Tesis del libro&#10;Escribe la enseñanza central y qué cambió en tu práctica…"
        onSubmitShortcut={handleSave}
        onChange={setDraft}
      />

      <div className="flex items-center gap-2">
        <PrimaryButton
          onClick={handleSave}
          disabled={busy || !isDirty}
          className="min-h-11 w-full sm:w-auto justify-center"
        >
          {busy ? "Guardando…" : "Guardar síntesis"}
        </PrimaryButton>
      </div>
    </div>
  );
}
