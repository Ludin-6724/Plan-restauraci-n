"use client";

import { useMemo, useState } from "react";
import { CalendarDays, CheckSquare } from "lucide-react";
import type { JournalEntry } from "@/lib/types";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { SlideSheet } from "@/components/ui/SlideSheet";
import {
  CALENDAR_CATEGORIES,
  CALENDAR_CATEGORY_META,
  type CalendarCategory,
} from "@/features/calendar/types";
import {
  RESPONSIBILITY_HORIZONS,
  RESPONSIBILITY_HORIZON_META,
  type ResponsibilityHorizon,
} from "@/features/responsibilities/types";
import { buildResponsibilityDraftFromJournal } from "@/features/responsibilities/utils/responsibility-buckets";
import type { ResponsibilityCreatePayload } from "@/features/responsibilities/hooks/use-responsibilities";
import { SERMON_BLOCK_LABELS, type JournalSermonBlock } from "../constants";
import { formatJournalDateShort } from "../utils/journal-helpers";

type Props = {
  entry: Pick<
    JournalEntry,
    "date" | "title" | "gracias" | "verdad" | "manana_hare" | "reflection" | "weekly_notes"
  > & { id?: string };
  initialBlock: JournalSermonBlock;
  saving: boolean;
  onSave: (payload: ResponsibilityCreatePayload) => Promise<void>;
  onClose: () => void;
};

/** Sheet to turn a journal reflection or "Mañana haré solo…" line into a tracked responsibility. */
export function JournalToResponsibilitySheet({
  entry,
  initialBlock,
  saving,
  onSave,
  onClose,
}: Props) {
  const initialDraft = useMemo(
    () => buildResponsibilityDraftFromJournal(entry, initialBlock),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- computed once per session mount
    []
  );

  const [selectedBlock, setSelectedBlock] =
    useState<JournalSermonBlock>(initialBlock);
  const [title, setTitle] = useState(initialDraft.title);
  const [notes, setNotes] = useState(initialDraft.notes);
  const [horizon, setHorizon] = useState<ResponsibilityHorizon>(
    initialDraft.suggestedHorizon
  );
  const [dueDate, setDueDate] = useState("");
  const [category, setCategory] = useState<CalendarCategory>("personal");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const availableBlocks = useMemo<JournalSermonBlock[]>(() => {
    const blocks: JournalSermonBlock[] = [];
    if (entry.manana_hare.trim()) blocks.push("manana_hare");
    if (entry.reflection?.trim()) blocks.push("reflection");
    if (entry.weekly_notes.trim()) blocks.push("weekly_notes");
    if (entry.verdad.trim()) blocks.push("verdad");
    if (entry.gracias.trim()) blocks.push("gracias");
    if (blocks.length > 1) blocks.push("all");
    return blocks;
  }, [entry]);

  const switchBlock = (blk: JournalSermonBlock) => {
    const next = buildResponsibilityDraftFromJournal(entry, blk);
    setSelectedBlock(blk);
    setTitle(next.title);
    setNotes(next.notes);
    setHorizon(next.suggestedHorizon);
    if (next.suggestedHorizon === "season") setDueDate("");
  };

  const canSave = title.trim().length > 0 && !saving;

  const handleSave = async () => {
    if (!canSave) return;
    setErrorMsg(null);
    try {
      await onSave({
        title: title.trim(),
        notes: notes.trim(),
        horizon,
        due_date: horizon === "season" ? null : dueDate.trim() || null,
        category,
        source_journal_id: entry.id ?? null,
        source_journal_date: entry.date,
        source_journal_block: selectedBlock,
        source: "DIARIO",
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "No se pudo guardar la responsabilidad."
      );
    }
  };

  return (
    <SlideSheet
      open
      title="Crear responsabilidad desde el diario"
      subtitle={`Diario · ${formatJournalDateShort(entry.date)}`}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <PrimaryButton
            onClick={() => void handleSave()}
            disabled={!canSave}
            className="min-h-11 inline-flex items-center gap-1.5"
          >
            <CheckSquare size={15} aria-hidden="true" />
            {saving ? "Guardando…" : "Guardar en Por hacer"}
          </PrimaryButton>
          <SecondaryButton onClick={onClose} className="min-h-11">
            Cancelar
          </SecondaryButton>
        </div>
      }
    >
      {errorMsg && (
        <div className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger-text">
          {errorMsg}
        </div>
      )}

      {availableBlocks.length > 1 && (
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-muted">
            ¿De qué parte del diario nace?
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {availableBlocks.map((blk) => {
              const active = selectedBlock === blk;
              return (
                <button
                  key={blk}
                  type="button"
                  aria-pressed={active}
                  onClick={() => switchBlock(blk)}
                  className={`min-h-9 rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "border-primary bg-primary text-on-primary font-semibold"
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

      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">
          ¿Qué responsabilidad concreta harás?
        </span>
        <input
          type="text"
          value={title}
          autoFocus
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ej. Hablar con honestidad con…, ordenar presupuestos…"
          className="input-field text-sm"
          maxLength={200}
        />
      </label>

      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium text-muted">
          ¿Para cuándo es?
        </legend>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {RESPONSIBILITY_HORIZONS.map((h) => {
            const meta = RESPONSIBILITY_HORIZON_META[h];
            const active = horizon === h;
            return (
              <button
                key={h}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setHorizon(h);
                  if (h === "season") setDueDate("");
                }}
                className={`min-h-10 rounded-xl border px-2.5 text-xs transition-colors cursor-pointer ${
                  active
                    ? "border-primary bg-primary text-on-primary font-semibold"
                    : "border-line bg-surface-soft text-ink hover:bg-hover"
                }`}
              >
                {meta.label}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-subtle">
          {RESPONSIBILITY_HORIZON_META[horizon].description}
        </p>
      </fieldset>

      {horizon !== "season" && (
        <label className="block space-y-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
            <CalendarDays size={13} aria-hidden="true" className="text-primary-bright" />
            Día específico en el calendario (opcional)
          </span>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="input-field !py-2 text-xs tabular-nums"
          />
          <p className="text-[11px] text-subtle">
            Si lo dejas vacío en Semana o Mes, aparecerá en el calendario como responsabilidad de ese horizonte/temporada.
          </p>
        </label>
      )}

      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium text-muted">Área</legend>
        <div className="flex flex-wrap gap-1.5">
          {CALENDAR_CATEGORIES.map((cat) => {
            const meta = CALENDAR_CATEGORY_META[cat];
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(cat)}
                className={`inline-flex items-center gap-1.5 min-h-9 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? "border-primary bg-primary/15 text-ink font-semibold"
                    : "border-line bg-surface-soft text-muted hover:text-ink hover:bg-hover"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: meta.dotColor }}
                />
                {meta.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">
          Contexto del diario (opcional)
        </span>
        <textarea
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Extracto o recordatorio útil…"
          className="input-field text-sm resize-y"
          maxLength={1500}
        />
      </label>
    </SlideSheet>
  );
}
