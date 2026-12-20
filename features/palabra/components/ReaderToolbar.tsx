"use client";

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Lightbulb,
  Maximize2,
  Minimize2,
  NotebookPen,
} from "lucide-react";

export type NavTarget = { bookKey: string; chapter: number; label: string } | null;

type Props = {
  title: string;
  pickerOpen: boolean;
  prefsOpen: boolean;
  focusMode: boolean;
  hasNotes: boolean;
  prevTarget: NavTarget;
  nextTarget: NavTarget;
  onTogglePicker: () => void;
  onTogglePrefs: () => void;
  onToggleFocus: () => void;
  onNavigate: (target: NonNullable<NavTarget>) => void;
  onOpenNotes: () => void;
  onNewIdea: () => void;
};

const iconBtn =
  "inline-flex items-center justify-center min-h-11 min-w-11 rounded-xl border border-line bg-surface-soft text-ink hover:bg-hover transition disabled:opacity-40";

export function ReaderToolbar({
  title,
  pickerOpen,
  prefsOpen,
  focusMode,
  hasNotes,
  prevTarget,
  nextTarget,
  onTogglePicker,
  onTogglePrefs,
  onToggleFocus,
  onNavigate,
  onOpenNotes,
  onNewIdea,
}: Props) {
  return (
    <div className="rounded-2xl border border-line bg-surface-raised/95 backdrop-blur-md p-2 shadow-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onTogglePicker}
          aria-expanded={pickerOpen}
          aria-controls="bible-book-chapter-picker"
          className="inline-flex items-center justify-between gap-2 min-h-11 flex-1 sm:flex-initial min-w-[10rem] px-3.5 rounded-xl border border-line bg-surface-soft text-sm font-semibold text-ink hover:bg-hover transition"
        >
          <span className="truncate">{title}</span>
          {pickerOpen ? (
            <ChevronUp size={16} aria-hidden="true" className="text-muted shrink-0" />
          ) : (
            <ChevronDown size={16} aria-hidden="true" className="text-muted shrink-0" />
          )}
        </button>

        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            disabled={!prevTarget}
            onClick={() => prevTarget && onNavigate(prevTarget)}
            title={prevTarget ? `Anterior: ${prevTarget.label}` : "Inicio del Nuevo Testamento"}
            aria-label={prevTarget ? `Capítulo anterior (${prevTarget.label})` : "Capítulo anterior"}
            className={iconBtn}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!nextTarget}
            onClick={() => nextTarget && onNavigate(nextTarget)}
            title={nextTarget ? `Siguiente: ${nextTarget.label}` : "Fin del Nuevo Testamento"}
            aria-label={nextTarget ? `Capítulo siguiente (${nextTarget.label})` : "Capítulo siguiente"}
            className={iconBtn}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="ml-auto inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={onNewIdea}
            title="Idea de prédica"
            aria-label="Nueva idea de prédica para este capítulo"
            className={iconBtn}
          >
            <Lightbulb size={17} aria-hidden="true" className="text-warning" />
          </button>
          <button
            type="button"
            onClick={onToggleFocus}
            aria-pressed={focusMode}
            title={focusMode ? "Salir del modo enfoque" : "Modo enfoque"}
            aria-label={focusMode ? "Salir del modo enfoque" : "Modo enfoque"}
            className={iconBtn}
          >
            {focusMode ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={onTogglePrefs}
            aria-expanded={prefsOpen}
            aria-controls="bible-reader-prefs-panel"
            aria-label="Ajustes de lectura"
            title="Ajustes de lectura"
            className={`inline-flex items-center justify-center min-h-11 min-w-11 px-3 rounded-xl border text-sm font-semibold transition ${
              prefsOpen
                ? "border-primary bg-primary text-on-primary"
                : "border-line bg-surface-soft text-ink hover:bg-hover"
            }`}
          >
            Aa
          </button>
          <button
            type="button"
            onClick={onOpenNotes}
            className={`${focusMode ? "" : "lg:hidden"} relative inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 rounded-xl border border-primary/40 bg-primary/15 text-sm font-semibold text-ink hover:bg-primary/20 transition`}
          >
            <NotebookPen size={16} aria-hidden="true" className="text-primary-bright" />
            <span>Notas</span>
            {hasNotes && <span aria-hidden="true" className="h-2 w-2 rounded-full bg-primary-bright" />}
          </button>
        </div>
      </div>
    </div>
  );
}
