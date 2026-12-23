"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, ChevronDown, ChevronUp, Feather, LayoutTemplate } from "lucide-react";
import type { SermonIdea, SermonIdeaStatus } from "@/lib/types";
import { NT_BOOKS } from "@/lib/seeds/nt-books";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { formatJournalDateShort } from "@/features/diario/utils/journal-helpers";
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
  onGoToPassage?: (ref?: { bookKey: string; chapter: number }) => void;
};

/** Capture/edit sheet for a sermon idea (anchored to a passage, born from journal, or standalone). */
export function SermonIdeaSheet({ draft, passageText, onSave, onClose, onGoToPassage }: Props) {
  const [title, setTitle] = useState(draft.title);
  const [content, setContent] = useState(draft.content);
  const [status, setStatus] = useState<SermonIdeaStatus>(draft.status);
  const [bookKey, setBookKey] = useState(draft.book_key);
  const [chapter, setChapter] = useState(draft.chapter || 1);
  const [verseStart, setVerseStart] = useState(
    draft.verse_start != null ? String(draft.verse_start) : ""
  );
  const [verseEnd, setVerseEnd] = useState(
    draft.verse_end != null ? String(draft.verse_end) : ""
  );
  const [showPassagePicker, setShowPassagePicker] = useState(!draft.book_key);
  const [dirty, setDirty] = useState(false);
  const [showPassage, setShowPassage] = useState(!draft.id);

  const selectedBook = useMemo(
    () => NT_BOOKS.find((b) => b.key === bookKey) ?? null,
    [bookKey]
  );

  const safeChapter = bookKey
    ? Math.max(1, Math.min(selectedBook?.chapters ?? 150, chapter || 1))
    : 1;
  const parsedStart = verseStart.trim() ? Math.max(1, Math.floor(Number(verseStart))) : null;
  const parsedEnd = verseEnd.trim() ? Math.max(1, Math.floor(Number(verseEnd))) : null;
  const safeStart = parsedStart && Number.isFinite(parsedStart) ? parsedStart : null;
  const safeEnd = parsedEnd && Number.isFinite(parsedEnd) ? parsedEnd : null;

  const refLabel = formatPassageRef({
    bookKey,
    chapter: safeChapter,
    verseStart: bookKey ? safeStart : null,
    verseEnd: bookKey && safeStart ? safeEnd : null,
  });

  const journalOriginLabel = draft.source_journal_date
    ? `Del diario · ${formatJournalDateShort(draft.source_journal_date)}`
    : "";

  const subtitle = [refLabel, journalOriginLabel].filter(Boolean).join(" · ") || "Idea libre";
  const hasContent = Boolean(title.trim() || content.trim());

  const save = () => {
    const fallbackTitle = refLabel
      ? `Idea · ${refLabel}`
      : draft.source_journal_date
        ? `Semilla del diario · ${formatJournalDateShort(draft.source_journal_date)}`
        : "Idea de prédica";

    onSave({
      ...draft,
      title: title.trim() || fallbackTitle,
      book_key: bookKey,
      chapter: safeChapter,
      verse_start: bookKey ? safeStart : null,
      verse_end: bookKey && safeStart ? safeEnd : null,
      content,
      status,
    });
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
      subtitle={subtitle}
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
          {onGoToPassage && bookKey && (
            <button
              type="button"
              onClick={() => {
                if (dirty && hasContent) save();
                onGoToPassage({ bookKey, chapter: safeChapter });
              }}
              className="ml-auto min-h-11 px-2 text-sm text-primary underline underline-offset-4 hover:text-primary-bright"
            >
              Ir al pasaje
            </button>
          )}
        </div>
      }
    >
      {draft.source_journal_date && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-spiritual-line bg-spiritual-soft/60 px-3 py-2.5">
          <div className="flex items-center gap-2 text-xs text-spiritual">
            <Feather size={14} aria-hidden="true" className="shrink-0" />
            <span>
              Nacida en tu diario el{" "}
              <strong className="font-semibold">
                {formatJournalDateShort(draft.source_journal_date)}
              </strong>
            </span>
          </div>
          <Link
            href={`/diario?date=${draft.source_journal_date}`}
            onClick={close}
            className="text-xs font-semibold text-spiritual underline underline-offset-4 hover:brightness-110"
          >
            Ver entrada del diario
          </Link>
        </div>
      )}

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

      {/* Optional Bible Passage Anchor */}
      <div className="rounded-xl border border-line bg-surface-soft/50 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted">
            <BookOpen size={14} aria-hidden="true" className="text-primary-bright" />
            <span>{refLabel ? `Pasaje: ${refLabel}` : "Anclar a un pasaje (opcional)"}</span>
          </div>
          <button
            type="button"
            onClick={() => setShowPassagePicker((v) => !v)}
            className="text-xs font-medium text-primary hover:text-primary-bright underline underline-offset-4"
          >
            {showPassagePicker ? "Ocultar" : refLabel ? "Cambiar" : "Elegir pasaje"}
          </button>
        </div>

        {showPassagePicker && (
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                aria-label="Libro bíblico"
                value={bookKey}
                onChange={(e) => {
                  setBookKey(e.target.value);
                  setChapter(1);
                  setVerseStart("");
                  setVerseEnd("");
                  setDirty(true);
                }}
                className="input-field !py-2 text-xs sm:col-span-2"
              >
                <option value="">Sin pasaje asignado</option>
                {NT_BOOKS.map((b) => (
                  <option key={b.key} value={b.key}>
                    {b.name}
                  </option>
                ))}
              </select>

              {selectedBook && (
                <label className="flex items-center gap-1.5">
                  <span className="text-[11px] text-subtle shrink-0">Cap.</span>
                  <input
                    type="number"
                    min={1}
                    max={selectedBook.chapters}
                    value={chapter}
                    onChange={(e) => {
                      setChapter(
                        Math.max(1, Math.min(selectedBook.chapters, Number(e.target.value) || 1))
                      );
                      setDirty(true);
                    }}
                    className="input-field !py-2 text-xs tabular-nums"
                  />
                </label>
              )}
            </div>

            {selectedBook && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-subtle">Versículo inicio (opc.)</span>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={verseStart}
                    onChange={(e) => {
                      setVerseStart(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="Ej. 8"
                    className="input-field !py-1.5 text-xs tabular-nums"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-subtle">Versículo fin (opc.)</span>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={verseEnd}
                    onChange={(e) => {
                      setVerseEnd(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="Ej. 10"
                    className="input-field !py-1.5 text-xs tabular-nums"
                  />
                </label>
              </div>
            )}
          </div>
        )}
      </div>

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
          placeholder="¿Qué te mostró Dios? Idea central, puntos, ilustraciones…"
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
