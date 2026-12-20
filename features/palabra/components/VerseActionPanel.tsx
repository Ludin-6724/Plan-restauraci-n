"use client";

import { Lightbulb, ListPlus, TextQuote, X } from "lucide-react";
import { PrimaryButton } from "@/components/ui/Glass";
import { HIGHLIGHTS } from "../constants";

type Props = {
  refLabel: string;
  isRange: boolean;
  /** Highlight color shared by every verse in the selection, or "" when mixed/none. */
  activeColor: string;
  anyHighlighted: boolean;
  multiSelect: boolean;
  commentDraft: string;
  commentSaved: boolean;
  onToggleMultiSelect: () => void;
  onHighlight: (color: string) => void;
  onCommentChange: (value: string) => void;
  onSaveComment: () => void;
  onInsertInNotes: () => void;
  onNewIdea: () => void;
  onClose: () => void;
};

const chipBtn =
  "inline-flex items-center gap-1.5 min-h-11 px-3 rounded-xl border text-sm font-medium transition";

export function VerseActionPanel({
  refLabel,
  isRange,
  activeColor,
  anyHighlighted,
  multiSelect,
  commentDraft,
  commentSaved,
  onToggleMultiSelect,
  onHighlight,
  onCommentChange,
  onSaveComment,
  onInsertInNotes,
  onNewIdea,
  onClose,
}: Props) {
  return (
    <div
      role="region"
      aria-label={`Acciones para ${refLabel}`}
      className="sticky bottom-[calc(var(--mobile-nav-height,4.5rem)+0.5rem)] lg:bottom-4 z-20 mt-4 rounded-xl border border-primary/30 bg-surface-raised p-3.5 space-y-3 shadow-lg"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">{refLabel}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar panel de versículo"
          className="inline-flex items-center justify-center min-h-11 min-w-11 -mr-2 -my-2 rounded-lg text-muted hover:bg-hover hover:text-ink transition"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onNewIdea}
          className={`${chipBtn} border-warning-line bg-warning-soft text-ink hover:bg-hover`}
        >
          <Lightbulb size={16} aria-hidden="true" className="text-warning" />
          Idea de prédica
        </button>
        <button type="button" onClick={onInsertInNotes} className={`${chipBtn} border-line bg-surface-soft text-ink hover:bg-hover`}>
          <TextQuote size={16} aria-hidden="true" />
          Citar en notas
        </button>
        <button
          type="button"
          onClick={onToggleMultiSelect}
          aria-pressed={multiSelect}
          className={`${chipBtn} ${
            multiSelect ? "border-primary bg-primary/15 text-ink" : "border-line bg-surface-soft text-ink hover:bg-hover"
          }`}
        >
          <ListPlus size={16} aria-hidden="true" />
          {multiSelect ? "Toca el último versículo" : "Seleccionar varios"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-muted uppercase tracking-wide mr-1">Subrayar</span>
        {HIGHLIGHTS.map((h) => (
          <button
            key={h.key}
            type="button"
            title={h.label}
            aria-label={`Subrayar en ${h.label}`}
            aria-pressed={activeColor === h.key}
            onClick={() => onHighlight(h.key)}
            className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-full hover:bg-hover transition"
          >
            <span
              className={`w-7 h-7 rounded-full ${h.className} border-2 transition ${
                activeColor === h.key ? "border-ink scale-110" : "border-line-strong"
              }`}
            />
          </button>
        ))}
        {anyHighlighted && (
          <button
            type="button"
            onClick={() => onHighlight("")}
            className="inline-flex items-center justify-center min-h-11 px-3 rounded-lg text-xs text-muted underline underline-offset-2 hover:bg-hover hover:text-ink transition"
          >
            Quitar subrayado
          </button>
        )}
      </div>

      {isRange ? (
        <p className="text-xs text-subtle">
          Los comentarios son por versículo. Selecciona uno solo para comentarlo.
        </p>
      ) : (
        <div className="space-y-2">
          <textarea
            className="input-field min-h-[64px] !text-sm"
            rows={2}
            aria-label={`Comentario sobre ${refLabel}`}
            placeholder="Comentario sobre este versículo…"
            value={commentDraft}
            onChange={(e) => onCommentChange(e.target.value)}
          />
          <div className="flex items-center gap-3">
            <PrimaryButton onClick={onSaveComment} className="min-h-11 text-on-primary">
              Guardar comentario
            </PrimaryButton>
            {commentSaved && <span className="text-xs text-primary-bright">Guardado ✓</span>}
          </div>
        </div>
      )}
    </div>
  );
}
