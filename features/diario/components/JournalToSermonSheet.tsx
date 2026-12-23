"use client";

import { useCallback, useMemo, useState } from "react";
import { BookOpen, LayoutTemplate, Lightbulb } from "lucide-react";
import type { JournalEntry, SermonIdea, SermonIdeaStatus } from "@/lib/types";
import { NT_BOOKS } from "@/lib/seeds/nt-books";
import { SERMON_STATUS, SERMON_TEMPLATE } from "@/features/palabra/constants";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { SlideSheet } from "@/components/ui/SlideSheet";
import { LiveNotesEditor } from "@/components/editor/LiveNotesEditor";
import { SERMON_BLOCK_LABELS, type JournalSermonBlock } from "../constants";
import { buildSermonDraftFromJournal, formatJournalDateShort } from "../utils/journal-helpers";

export type JournalSermonSeedInput = Omit<SermonIdea, "id" | "created_at" | "updated_at">;

type Props = {
  entry: Pick<
    JournalEntry,
    "date" | "title" | "gracias" | "verdad" | "manana_hare" | "reflection" | "weekly_notes"
  > & { id?: string };
  initialBlock: JournalSermonBlock;
  onSave: (idea: JournalSermonSeedInput) => void;
  onClose: () => void;
};

/** Sheet to distill a journal entry (or single pillar) into a linked SermonIdea. */
export function JournalToSermonSheet({ entry, initialBlock, onSave, onClose }: Props) {
  const initialDraft = useMemo(
    () => buildSermonDraftFromJournal(entry, initialBlock),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- computed once per mounted session
    []
  );

  const [selectedBlock, setSelectedBlock] = useState<JournalSermonBlock>(initialBlock);
  const [title, setTitle] = useState(initialDraft.title);
  const [content, setContent] = useState(initialDraft.content);
  const [status, setStatus] = useState<SermonIdeaStatus>("seed");
  const [bookKey, setBookKey] = useState("");
  const [chapter, setChapter] = useState(1);
  const [verseStart, setVerseStart] = useState("");
  const [verseEnd, setVerseEnd] = useState("");
  const [editorEpoch, setEditorEpoch] = useState(0);

  const availableBlocks = useMemo<JournalSermonBlock[]>(() => {
    const blocks: JournalSermonBlock[] = ["all"];
    if (entry.verdad.trim()) blocks.push("verdad");
    if (entry.gracias.trim()) blocks.push("gracias");
    if (entry.reflection?.trim()) blocks.push("reflection");
    if (entry.manana_hare.trim()) blocks.push("manana_hare");
    if (entry.weekly_notes.trim()) blocks.push("weekly_notes");
    return blocks;
  }, [entry]);

  const selectedBook = useMemo(
    () => NT_BOOKS.find((b) => b.key === bookKey) ?? null,
    [bookKey]
  );

  const switchSourceBlock = (block: JournalSermonBlock) => {
    const next = buildSermonDraftFromJournal(entry, block);
    setSelectedBlock(block);
    setTitle(next.title);
    setContent(next.content);
    setEditorEpoch((n) => n + 1);
  };

  const appendTemplate = () => {
    const next = content.trim() ? `${content.trim()}\n\n${SERMON_TEMPLATE}` : SERMON_TEMPLATE;
    setContent(next);
    setEditorEpoch((n) => n + 1);
  };

  const canSave = Boolean(title.trim() || content.trim());

  const handleSave = useCallback(() => {
    if (!canSave) return;
    const vStart = verseStart.trim() ? Math.max(1, Math.floor(Number(verseStart))) : null;
    const vEnd = verseEnd.trim() ? Math.max(1, Math.floor(Number(verseEnd))) : null;
    const safeStart = vStart && Number.isFinite(vStart) ? vStart : null;
    const safeEnd = vEnd && Number.isFinite(vEnd) ? vEnd : null;

    onSave({
      title: title.trim() || `Semilla del diario · ${formatJournalDateShort(entry.date)}`,
      book_key: bookKey,
      chapter: bookKey ? Math.max(1, Math.min(selectedBook?.chapters ?? 150, chapter)) : 1,
      verse_start: bookKey ? safeStart : null,
      verse_end: bookKey && safeStart ? safeEnd : null,
      content: content.trim(),
      status,
      source_journal_id: entry.id ?? null,
      source_journal_date: entry.date,
    });
    onClose();
  }, [
    bookKey,
    canSave,
    chapter,
    content,
    entry.date,
    entry.id,
    onClose,
    onSave,
    selectedBook?.chapters,
    status,
    title,
    verseEnd,
    verseStart,
  ]);

  return (
    <SlideSheet
      open
      title="Sembrar idea de prédica"
      subtitle={`Desde tu diario · ${formatJournalDateShort(entry.date)}`}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <PrimaryButton onClick={handleSave} disabled={!canSave} className="min-h-11">
            <Lightbulb size={15} aria-hidden="true" />
            Guardar en Ideas de prédica
          </PrimaryButton>
          <SecondaryButton onClick={onClose} className="min-h-11">
            Cancelar
          </SecondaryButton>
        </div>
      }
    >
      {/* Source Block Picker */}
      {availableBlocks.length > 1 && (
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-muted">¿Qué parte del diario traer?</legend>
          <div className="flex flex-wrap gap-1.5">
            {availableBlocks.map((blk) => {
              const active = selectedBlock === blk;
              return (
                <button
                  key={blk}
                  type="button"
                  aria-pressed={active}
                  onClick={() => switchSourceBlock(blk)}
                  className={`min-h-9 rounded-xl border px-3 text-xs font-medium transition-colors ${
                    active
                      ? "border-spiritual-line bg-spiritual-soft text-spiritual font-semibold"
                      : "border-line bg-surface-soft text-muted hover:text-ink hover:bg-hover"
                  }`}
                >
                  {SERMON_BLOCK_LABELS[blk]}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {/* Title */}
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">Título de la idea</span>
        <input
          type="text"
          value={title}
          autoFocus
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ej. Cuando soltar el control abre espacio a la gracia"
          className="input-field font-serif text-base"
        />
      </label>

      {/* Optional Bible Passage */}
      <div className="rounded-2xl border border-line bg-surface-soft/50 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted">
          <BookOpen size={14} aria-hidden="true" className="text-primary-bright" />
          <span>Pasaje bíblico (opcional)</span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <select
            aria-label="Libro bíblico opcional"
            value={bookKey}
            onChange={(e) => {
              setBookKey(e.target.value);
              setChapter(1);
              setVerseStart("");
              setVerseEnd("");
            }}
            className="input-field !py-2 text-xs sm:col-span-2"
          >
            <option value="">Sin pasaje todavía (nacida del diario)</option>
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
                onChange={(e) =>
                  setChapter(
                    Math.max(1, Math.min(selectedBook.chapters, Number(e.target.value) || 1))
                  )
                }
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
                onChange={(e) => setVerseStart(e.target.value)}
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
                onChange={(e) => setVerseEnd(e.target.value)}
                placeholder="Ej. 10"
                className="input-field !py-1.5 text-xs tabular-nums"
              />
            </label>
          </div>
        )}
      </div>

      {/* Status */}
      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium text-muted">Estado</legend>
        <div className="flex flex-wrap gap-1.5">
          {SERMON_STATUS.map((s) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={status === s.key}
              onClick={() => setStatus(s.key)}
              className={`min-h-10 px-3 rounded-xl border text-xs transition-colors ${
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

      {/* Rich Markdown Development */}
      <div className="space-y-1.5">
        <span className="text-xs font-medium text-muted">Desarrollo de la semilla</span>
        <LiveNotesEditor
          value={content}
          docKey={`sow-${entry.date}-${editorEpoch}`}
          minHeightClass="min-h-[26vh]"
          ariaLabel="Desarrollo de la idea de prédica"
          placeholder="Desarrolla la idea central, puntos o ilustración…"
          onSubmitShortcut={handleSave}
          onChange={setContent}
          toolbarExtra={
            <button
              type="button"
              onClick={appendTemplate}
              className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg border border-line bg-surface-soft text-xs font-medium text-ink hover:bg-hover transition-colors"
            >
              <LayoutTemplate size={14} aria-hidden="true" />
              Plantilla bosquejo
            </button>
          }
        />
      </div>
    </SlideSheet>
  );
}
