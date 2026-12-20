"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, LayoutTemplate } from "lucide-react";
import type { SermonIdea, SermonIdeaStatus } from "@/lib/types";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { SERMON_STATUS, SERMON_TEMPLATE } from "../constants";
import { formatPassageRef } from "../utils/passage-ref";
import { LiveNotesEditor } from "./LiveNotesEditor";
import { PalabraSheet } from "./PalabraSheet";

export type SermonIdeaDraft = Omit<SermonIdea, "id" | "created_at" | "updated_at"> & { id?: string };

type Props = {
  draft: SermonIdeaDraft;
  passageText: string;
  onSave: (idea: SermonIdeaDraft) => void;
  onClose: () => void;
  onGoToPassage?: () => void;
};

/** Capture/edit sheet for a sermon idea anchored to a passage. Mount with a `key` per draft. */
export function SermonIdeaSheet({ draft, passageText, onSave, onClose, onGoToPassage }: Props) {
  const [title, setTitle] = useState(draft.title);
  const [content, setContent] = useState(draft.content);
  const [status, setStatus] = useState<SermonIdeaStatus>(draft.status);
  const [dirty, setDirty] = useState(false);
  const [showPassage, setShowPassage] = useState(!draft.id);

  const refLabel = formatPassageRef({
    bookKey: draft.book_key,
    chapter: draft.chapter,
    verseStart: draft.verse_start,
    verseEnd: draft.verse_end,
  });
  const hasContent = Boolean(title.trim() || content.trim());

  const save = () => {
    onSave({ ...draft, title: title.trim() || `Idea · ${refLabel}`, content, status });
    setDirty(false);
  };

  const close = () => {
    if (dirty && hasContent) save();
    onClose();
  };

  return (
    <PalabraSheet
      open
      title={draft.id ? "Editar idea de prédica" : "Nueva idea de prédica"}
      subtitle={refLabel}
      onClose={close}
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <PrimaryButton
            onClick={() => {
              save();
              onClose();
            }}
            disabled={!hasContent}
            className="min-h-11 text-on-primary"
          >
            Guardar idea
          </PrimaryButton>
          <SecondaryButton onClick={close} className="min-h-11">
            {dirty && hasContent ? "Guardar y cerrar" : "Cerrar"}
          </SecondaryButton>
          {onGoToPassage && (
            <button
              type="button"
              onClick={onGoToPassage}
              className="ml-auto min-h-11 px-2 text-sm text-primary underline underline-offset-4 hover:text-primary-bright"
            >
              Ir al pasaje
            </button>
          )}
        </div>
      }
    >
      {passageText && (
        <div className="rounded-xl border border-reader-line bg-reader text-reader-ink">
          <button
            type="button"
            onClick={() => setShowPassage((v) => !v)}
            aria-expanded={showPassage}
            className="w-full min-h-11 flex items-center justify-between gap-2 px-3 text-left text-xs font-semibold uppercase tracking-wide text-reader-muted"
          >
            Texto del pasaje
            {showPassage ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
          </button>
          {showPassage && (
            <p className="px-3 pb-3 text-sm font-serif leading-relaxed max-h-48 overflow-y-auto">{passageText}</p>
          )}
        </div>
      )}

      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">Título</span>
        <input
          className="input-field"
          value={title}
          autoFocus
          placeholder={`Ej: "Salvos por gracia, no por obras"`}
          onChange={(e) => {
            setTitle(e.target.value);
            setDirty(true);
          }}
        />
      </label>

      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium text-muted">Estado</legend>
        <div className="flex flex-wrap gap-1.5">
          {SERMON_STATUS.map((s) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={status === s.key}
              onClick={() => {
                setStatus(s.key);
                setDirty(true);
              }}
              className={`min-h-11 px-3 rounded-xl border text-sm transition ${
                status === s.key
                  ? "border-primary bg-primary text-on-primary font-semibold"
                  : "border-line bg-surface-soft text-ink hover:bg-hover"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <span className="text-xs font-medium text-muted">Desarrollo</span>
        <LiveNotesEditor
          value={content}
          docKey={draft.id ?? "new-idea"}
          minHeightClass="min-h-[30vh]"
          ariaLabel="Desarrollo de la idea de prédica"
          placeholder="¿Qué te mostró Dios en este pasaje? Idea central, puntos, ilustraciones…"
          onChange={(md) => {
            setContent(md);
            setDirty(true);
          }}
          toolbarExtra={
            !content.trim() ? (
              <button
                type="button"
                onClick={() => {
                  setContent(SERMON_TEMPLATE);
                  setDirty(true);
                }}
                className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg border border-line bg-surface-soft text-xs font-medium text-ink hover:bg-hover transition"
              >
                <LayoutTemplate size={14} aria-hidden="true" />
                Usar plantilla
              </button>
            ) : null
          }
        />
      </div>
    </PalabraSheet>
  );
}
