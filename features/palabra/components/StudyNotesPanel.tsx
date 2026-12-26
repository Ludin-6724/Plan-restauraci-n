"use client";

import { PanelRightClose } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import { LiveNotesEditor } from "./LiveNotesEditor";
import { PalabraSheet } from "./PalabraSheet";

const PLACEHOLDER =
  "Escribe aquí tus notas de este capítulo: qué te dice Dios, qué te llama la atención, qué vas a aplicar…";

type DesktopCardProps = {
  title: string;
  status: string;
  value: string;
  docKey: string;
  onChange: (markdown: string) => void;
  focusMode: boolean;
  onCollapse: () => void;
};

/** Calm desktop side panel for chapter study notes, designed to sit beside BibleReader in StudySplitPane. */
export function StudyNotesDesktopCard({
  title,
  status,
  value,
  docKey,
  onChange,
  focusMode,
  onCollapse,
}: DesktopCardProps) {
  return (
    <GlassCard
      className={`flex flex-col lg:sticky space-y-2.5 ${
        focusMode
          ? "lg:top-[4.5rem] lg:max-h-[calc(100vh-5.5rem)]"
          : "lg:top-[4.75rem] lg:max-h-[calc(100vh-6rem)]"
      }`}
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-line/70 shrink-0">
        <h3 className="text-sm font-semibold text-ink truncate">{title}</h3>
        <div className="flex items-center gap-2 shrink-0">
          {status && (
            <span
              className="text-[11px] text-primary-bright/90"
              title="Las notas son por capítulo y se guardan automáticamente en tu nube"
              aria-live="polite"
            >
              {status}
            </span>
          )}
          <button
            type="button"
            onClick={onCollapse}
            title="Ocultar panel de notas (N)"
            aria-label="Ocultar panel de notas"
            className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-subtle hover:bg-hover hover:text-ink transition-colors"
          >
            <PanelRightClose size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto -mx-1 px-1">
        <LiveNotesEditor
          value={value}
          docKey={docKey}
          onChange={onChange}
          minHeightClass="min-h-[50vh]"
          ariaLabel={title}
          placeholder={PLACEHOLDER}
          quietChrome
        />
      </div>
    </GlassCard>
  );
}

type SheetProps = {
  title: string;
  status: string;
  value: string;
  docKey: string;
  onChange: (markdown: string) => void;
  sheetOpen: boolean;
  onCloseSheet: () => void;
};

/** Mobile slide-over notes drawer (< 1024px). */
export function StudyNotesSheet({
  title,
  status,
  value,
  docKey,
  onChange,
  sheetOpen,
  onCloseSheet,
}: SheetProps) {
  return (
    <PalabraSheet
      open={sheetOpen}
      title={title}
      subtitle={<span aria-live="polite">{status || "Se guardan automáticamente"}</span>}
      onClose={onCloseSheet}
      mobileOnly
    >
      <LiveNotesEditor
        value={value}
        docKey={docKey}
        onChange={onChange}
        minHeightClass="min-h-[38vh]"
        ariaLabel={title}
        placeholder={PLACEHOLDER}
        quietChrome
      />
    </PalabraSheet>
  );
}
