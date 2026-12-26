"use client";

import type { RefObject } from "react";
import {
  BookOpenText,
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
  introOpen: boolean;
  focusMode: boolean;
  notesOpen: boolean;
  hasNotes: boolean;
  prevTarget: NavTarget;
  nextTarget: NavTarget;
  progressBarRef?: RefObject<HTMLDivElement | null>;
  onTogglePicker: () => void;
  onTogglePrefs: () => void;
  onToggleIntro: () => void;
  onToggleFocus: () => void;
  onToggleNotesPane: () => void;
  onNavigate: (target: NonNullable<NavTarget>) => void;
  onOpenNotesSheet: () => void;
  onNewIdea: () => void;
};

const iconBtn =
  "inline-flex items-center justify-center min-h-11 min-w-11 rounded-xl border border-line bg-surface-soft text-ink hover:bg-hover transition disabled:opacity-40";

export function ReaderToolbar({
  title,
  pickerOpen,
  prefsOpen,
  introOpen,
  focusMode,
  notesOpen,
  hasNotes,
  prevTarget,
  nextTarget,
  progressBarRef,
  onTogglePicker,
  onTogglePrefs,
  onToggleIntro,
  onToggleFocus,
  onToggleNotesPane,
  onNavigate,
  onOpenNotesSheet,
  onNewIdea,
}: Props) {
  const anyOverlayOpen = pickerOpen || prefsOpen || introOpen;

  return (
    <div
      data-quiet={focusMode && !anyOverlayOpen ? "true" : undefined}
      className="study-toolbar relative overflow-hidden rounded-2xl border border-line bg-surface-raised/95 backdrop-blur-md p-2 shadow-sm transition-opacity duration-200"
    >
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
            onClick={onToggleIntro}
            aria-expanded={introOpen}
            aria-controls="bible-book-intro-panel"
            title="Contexto e introducción del libro"
            aria-label="Contexto e introducción del libro"
            className={`inline-flex items-center justify-center gap-1.5 min-h-11 min-w-11 px-2.5 rounded-xl border text-xs font-medium transition ${
              introOpen
                ? "border-primary bg-primary text-on-primary font-semibold"
                : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
            }`}
          >
            <BookOpenText size={16} aria-hidden="true" />
            <span className="hidden xl:inline">Contexto</span>
          </button>

          <button
            type="button"
            onClick={onNewIdea}
            title="Idea de prédica"
            aria-label="Nueva idea de prédica para este capítulo"
            className={iconBtn}
          >
            <Lightbulb size={17} aria-hidden="true" className="text-warning" />
          </button>

          {/* Desktop split notes toggle (works in both normal and focus mode) */}
          <button
            type="button"
            onClick={onToggleNotesPane}
            aria-pressed={notesOpen}
            title={notesOpen ? "Ocultar notas (N)" : "Mostrar notas junto a la lectura (N)"}
            aria-label={notesOpen ? "Ocultar panel de notas" : "Mostrar panel de notas"}
            className={`hidden lg:inline-flex relative items-center justify-center gap-1.5 min-h-11 px-3 rounded-xl border text-xs font-semibold transition ${
              notesOpen
                ? "border-primary/40 bg-primary/15 text-ink hover:bg-primary/20"
                : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
            }`}
          >
            <NotebookPen
              size={15}
              aria-hidden="true"
              className={notesOpen ? "text-primary-bright" : ""}
            />
            <span>Notas</span>
            {hasNotes && !notesOpen && (
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-primary-bright" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleFocus}
            aria-pressed={focusMode}
            title={focusMode ? "Salir del modo enfoque (Esc)" : "Modo enfoque sin distracciones (F)"}
            aria-label={focusMode ? "Salir del modo enfoque" : "Modo enfoque sin distracciones"}
            className={`inline-flex items-center justify-center gap-1.5 min-h-11 min-w-11 px-2.5 rounded-xl border text-xs font-semibold transition ${
              focusMode
                ? "border-primary/50 bg-primary/15 text-ink hover:bg-primary/25"
                : "border-line bg-surface-soft text-ink hover:bg-hover"
            }`}
          >
            {focusMode ? (
              <>
                <Minimize2 size={16} aria-hidden="true" />
                <span className="hidden sm:inline">Salir</span>
              </>
            ) : (
              <Maximize2 size={16} aria-hidden="true" />
            )}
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

          {/* Mobile notes drawer trigger */}
          <button
            type="button"
            onClick={onOpenNotesSheet}
            className="lg:hidden relative inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 rounded-xl border border-primary/40 bg-primary/15 text-sm font-semibold text-ink hover:bg-primary/20 transition"
          >
            <NotebookPen size={16} aria-hidden="true" className="text-primary-bright" />
            <span>Notas</span>
            {hasNotes && <span aria-hidden="true" className="h-2 w-2 rounded-full bg-primary-bright" />}
          </button>
        </div>
      </div>

      {/* Subtle 2px chapter reading progress hairline updated via ref (zero React re-renders) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-line/35"
      >
        <div
          ref={progressBarRef}
          className="h-full w-full origin-left bg-primary/70 will-change-transform"
          style={{ transform: "scaleX(0)" }}
        />
      </div>
    </div>
  );
}
