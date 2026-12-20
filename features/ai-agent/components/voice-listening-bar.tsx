"use client";

import { Send, X } from "lucide-react";

interface VoiceListeningBarProps {
  transcript: string;
  onCancel: () => void;
  onSendNow: () => void;
}

/**
 * Live voice-dictation feedback ribbon with GPU-composited audio bars
 * (disabled automatically under prefers-reduced-motion) and explicit controls.
 */
export function VoiceListeningBar({
  transcript,
  onCancel,
  onSendNow,
}: VoiceListeningBarProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-between gap-2 rounded-xl border border-danger-line bg-danger-soft px-3 py-2"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span className="colibri-voice-bars" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
          <span />
        </span>
        <p className="text-xs text-ink truncate">
          {transcript.trim() || "Escuchando tu voz…"}
        </p>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancelar dictado"
          className="inline-flex h-7 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-muted hover:text-ink"
        >
          <X size={12} />
          <span>Cancelar</span>
        </button>
        {transcript.trim().length >= 2 && (
          <button
            type="button"
            onClick={onSendNow}
            aria-label="Enviar dictado ahora"
            className="inline-flex h-7 items-center gap-1 rounded-lg bg-primary px-2.5 text-[11px] font-semibold text-on-primary"
          >
            <Send size={11} />
            <span>Enviar</span>
          </button>
        )}
      </div>
    </div>
  );
}
