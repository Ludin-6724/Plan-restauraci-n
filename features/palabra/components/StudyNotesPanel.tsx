"use client";

import { GlassCard } from "@/components/ui/Glass";
import { LiveNotesEditor } from "./LiveNotesEditor";
import { PalabraSheet } from "./PalabraSheet";

type Props = {
  title: string;
  status: string;
  value: string;
  docKey: string;
  onChange: (markdown: string) => void;
  sheetOpen: boolean;
  onCloseSheet: () => void;
  /** In focus mode the side panel is hidden and notes open as a drawer on desktop too. */
  focusMode: boolean;
};

const PLACEHOLDER =
  "Escribe aquí tus notas de este capítulo: qué te dice Dios, qué no entiendes, qué vas a aplicar… El formato se ve mientras escribes.";

export function StudyNotesPanel({ title, status, value, docKey, onChange, sheetOpen, onCloseSheet, focusMode }: Props) {
  return (
    <>
      {!focusMode && (
        <GlassCard className="hidden lg:flex lg:flex-col lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] space-y-3">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <h3 className="text-sm font-semibold text-ink">{title}</h3>
            <span className="text-[11px] text-primary-bright" aria-live="polite">
              {status}
            </span>
          </div>
          <div className="min-h-0 overflow-y-auto -mx-1 px-1">
            <LiveNotesEditor
              value={value}
              docKey={docKey}
              onChange={onChange}
              minHeightClass="min-h-[40vh]"
              ariaLabel={title}
              placeholder={PLACEHOLDER}
            />
          </div>
          <p className="text-[11px] text-subtle shrink-0">
            Las notas son por capítulo y se guardan automáticamente en tu nube.
          </p>
        </GlassCard>
      )}

      <PalabraSheet
        open={sheetOpen}
        title={title}
        subtitle={<span aria-live="polite">{status || "Se guardan automáticamente"}</span>}
        onClose={onCloseSheet}
        mobileOnly={!focusMode}
      >
        <LiveNotesEditor
          value={value}
          docKey={docKey}
          onChange={onChange}
          minHeightClass="min-h-[38vh]"
          ariaLabel={title}
          placeholder={PLACEHOLDER}
        />
      </PalabraSheet>
    </>
  );
}
