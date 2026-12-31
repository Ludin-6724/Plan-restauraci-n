"use client";

import { useCallback, useState } from "react";
import { LayoutTemplate, Pin } from "lucide-react";
import type { BookNote, BookNoteKind } from "@/lib/types";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { SlideSheet } from "@/components/ui/SlideSheet";
import { LiveNotesEditor } from "@/components/editor/LiveNotesEditor";
import {
  BOOK_NOTE_KINDS,
  BOOK_NOTE_KIND_MAP,
  READING_NOTE_TEMPLATES,
} from "../constants";

export type BookNoteDraft = {
  id?: string;
  book_id: string;
  title: string;
  kind: BookNoteKind;
  location: string;
  pinned: boolean;
  content: string;
};

type Props = {
  draft: BookNoteDraft;
  bookTitle: string;
  busy?: boolean;
  onSave: (draft: BookNoteDraft) => void;
  onClose: () => void;
};

/** Create/edit sheet for a structured reading note. Mount with a `key` per session. */
export function BookNoteSheet({ draft, bookTitle, busy, onSave, onClose }: Props) {
  const [kind, setKind] = useState<BookNoteKind>(draft.kind);
  const [title, setTitle] = useState(draft.title);
  const [location, setLocation] = useState(draft.location);
  const [pinned, setPinned] = useState(draft.pinned);
  const [content, setContent] = useState(draft.content);
  const [dirty, setDirty] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [templateEpoch, setTemplateEpoch] = useState(0);

  const canSave = Boolean(content.trim()) && !busy;
  const kindMeta = BOOK_NOTE_KIND_MAP[kind];

  const handleSave = useCallback(() => {
    if (!content.trim() || busy) return;
    onSave({
      id: draft.id,
      book_id: draft.book_id,
      title: title.trim(),
      kind,
      location: location.trim(),
      pinned,
      content: content.trim(),
    });
    setDirty(false);
    onClose();
  }, [busy, content, draft.book_id, draft.id, kind, location, onClose, onSave, pinned, title]);

  const handleClose = useCallback(() => {
    if (dirty && content.trim()) {
      handleSave();
      return;
    }
    onClose();
  }, [content, dirty, handleSave, onClose]);

  const applyTemplate = (templateId: string) => {
    const tpl = READING_NOTE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    setKind(tpl.kind);
    setContent(tpl.markdown);
    setDirty(true);
    setShowTemplates(false);
    setTemplateEpoch((n) => n + 1);
  };

  return (
    <SlideSheet
      open
      title={draft.id ? "Editar nota de lectura" : "Nueva nota de lectura"}
      subtitle={bookTitle}
      onClose={handleClose}
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <PrimaryButton
            onClick={handleSave}
            disabled={!canSave}
            className="min-h-11 flex-1 sm:flex-none justify-center"
          >
            {busy ? "Guardando…" : draft.id ? "Guardar cambios" : "Guardar nota"}
          </PrimaryButton>
          <SecondaryButton onClick={onClose} className="min-h-11">
            {dirty ? "Descartar" : "Cancelar"}
          </SecondaryButton>
          <button
            type="button"
            aria-pressed={pinned}
            onClick={() => {
              setPinned((v) => !v);
              setDirty(true);
            }}
            className={`sm:ml-auto inline-flex items-center justify-center gap-1.5 min-h-11 px-3 rounded-xl border text-xs font-medium transition-colors ${
              pinned
                ? "border-spiritual-line bg-spiritual-soft text-spiritual"
                : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
            }`}
          >
            <Pin size={14} aria-hidden="true" />
            <span className="hidden sm:inline">{pinned ? "Destacada" : "Destacar"}</span>
          </button>
        </div>
      }
    >
      {/* Note type selector */}
      <fieldset className="space-y-1.5 min-w-0">
        <legend className="text-xs font-medium text-muted">Tipo de nota</legend>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none sm:flex-wrap sm:overflow-visible sm:pb-0">
          {BOOK_NOTE_KINDS.map((item) => {
            const active = kind === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setKind(item.key);
                  setDirty(true);
                }}
                className={`shrink-0 min-h-10 sm:min-h-11 px-3 rounded-xl border text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary text-on-primary font-semibold"
                    : "border-line bg-surface-soft text-ink hover:bg-hover"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Compact optional metadata row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 min-w-0">
        <label className="block space-y-1 sm:col-span-2 min-w-0">
          <span className="text-xs font-medium text-muted">Título (opcional)</span>
          <input
            type="text"
            name="note_title"
            autoComplete="off"
            value={title}
            placeholder="Ej. Sistemas antes que metas…"
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
            className="input-field text-base sm:text-sm"
          />
        </label>
        <label className="block space-y-1 min-w-0">
          <span className="text-xs font-medium text-muted">Cap. / página</span>
          <input
            type="text"
            name="note_location"
            autoComplete="off"
            value={location}
            placeholder="Ej. Cap. 4 · p. 82…"
            onChange={(e) => {
              setLocation(e.target.value);
              setDirty(true);
            }}
            className="input-field text-base sm:text-sm"
          />
        </label>
      </div>

      {/* Quick reading templates when empty */}
      {!content.trim() && (
        <div className="space-y-1.5">
          <button
            type="button"
            aria-expanded={showTemplates}
            onClick={() => setShowTemplates((v) => !v)}
            className="inline-flex items-center gap-1.5 min-h-9 px-2.5 rounded-lg border border-line bg-surface-soft text-xs font-medium text-muted hover:text-ink hover:bg-hover transition-colors"
          >
            <LayoutTemplate size={14} aria-hidden="true" />
            {showTemplates ? "Ocultar plantillas" : "Usar una plantilla de lectura"}
          </button>
          {showTemplates && (
            <div className="flex flex-wrap gap-1.5">
              {READING_NOTE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl.id)}
                  className="min-h-10 px-3 rounded-xl border border-primary/35 bg-primary/10 text-xs font-medium text-primary-bright hover:bg-primary/20 transition-colors"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Rich Markdown WYSIWYG editor */}
      <div className="space-y-1.5">
        <span className="text-xs font-medium text-muted">Contenido</span>
        <LiveNotesEditor
          value={content}
          docKey={`${draft.id ?? "new"}-${templateEpoch}`}
          minHeightClass="min-h-[30vh]"
          ariaLabel="Contenido de la nota de lectura"
          placeholder={kindMeta.placeholder}
          onSubmitShortcut={handleSave}
          onChange={(md) => {
            setContent(md);
            setDirty(true);
          }}
        />
      </div>
    </SlideSheet>
  );
}

export function createDraftFromNote(note: BookNote): BookNoteDraft {
  return {
    id: note.id,
    book_id: note.book_id,
    title: note.title ?? "",
    kind: note.kind ?? "note",
    location: note.location ?? "",
    pinned: Boolean(note.pinned),
    content: note.content,
  };
}
