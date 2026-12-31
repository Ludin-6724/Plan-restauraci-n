"use client";

import { useState, type FormEvent } from "react";
import { BookmarkCheck, Trash2 } from "lucide-react";
import type { ReadingLog } from "@/lib/types";
import { todayISO } from "@/lib/plan-calendar";
import { PrimaryButton } from "@/components/ui/Glass";

type Props = {
  bookId: string;
  logs: ReadingLog[];
  busy?: boolean;
  onAddLog: (input: { book_id: string; date: string; progress_label: string; notes: string }) => void;
  onDeleteLog: (log: ReadingLog) => void;
};

/** Contextual reading progress tracker inside the active book workspace. Mount with `key={book.id}`. */
export function BookProgressPanel({ bookId, logs, busy, onAddLog, onDeleteLog }: Props) {
  const [progressLabel, setProgressLabel] = useState("");
  const [notes, setNotes] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || (!progressLabel.trim() && !notes.trim())) return;
    onAddLog({
      book_id: bookId,
      date: todayISO(),
      progress_label: progressLabel.trim(),
      notes: notes.trim(),
    });
    setProgressLabel("");
    setNotes("");
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-line bg-surface-soft p-3.5 sm:p-4 space-y-3 min-w-0"
      >
        <div className="flex items-center gap-2 text-ink">
          <BookmarkCheck size={16} className="text-primary-bright shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold">Registrar avance de hoy</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1 min-w-0">
            <span className="text-xs font-medium text-muted">Capítulo / páginas</span>
            <input
              type="text"
              name="progress_label"
              autoComplete="off"
              value={progressLabel}
              onChange={(e) => setProgressLabel(e.target.value)}
              placeholder="Ej. Cap. 4 · págs. 80–95…"
              className="input-field text-base sm:text-sm"
            />
          </label>
          <label className="block space-y-1 min-w-0">
            <span className="text-xs font-medium text-muted">Resumen breve (opcional)</span>
            <input
              type="text"
              name="progress_note"
              autoComplete="off"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Idea rápida de la sesión…"
              className="input-field text-base sm:text-sm"
            />
          </label>
        </div>
        <PrimaryButton
          type="submit"
          disabled={busy || (!progressLabel.trim() && !notes.trim())}
          className="min-h-11 w-full sm:w-auto justify-center"
        >
          {busy ? "Guardando…" : "Guardar avance"}
        </PrimaryButton>
      </form>

      {logs.length === 0 ? (
        <p className="text-sm text-subtle py-6 text-center rounded-2xl border border-dashed border-line">
          Aún no hay avances registrados en este libro.
        </p>
      ) : (
        <ul className="space-y-2">
          {logs.map((log) => (
            <li
              key={log.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-line bg-sunken px-3.5 py-2.5"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-primary-bright tabular-nums">
                    {log.date}
                  </span>
                  <span className="text-sm font-medium text-ink break-words">
                    {log.progress_label || "Sesión de lectura"}
                  </span>
                </div>
                {log.notes ? (
                  <p className="text-xs text-muted leading-relaxed break-words">{log.notes}</p>
                ) : null}
              </div>
              <button
                type="button"
                aria-label="Eliminar avance"
                onClick={() => onDeleteLog(log)}
                className="inline-flex items-center justify-center min-h-11 min-w-11 -my-1.5 -mr-2 rounded-lg text-danger-text hover:bg-danger-soft transition-colors shrink-0"
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
