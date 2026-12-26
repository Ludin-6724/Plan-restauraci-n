"use client";

import { useEffect, useState } from "react";
import { Trash2, X } from "lucide-react";

const AUTO_DISARM_MS = 4500;

export interface ConfirmDeleteButtonProps {
  onConfirm: () => Promise<void> | void;
  disabled?: boolean;
  ariaLabel: string;
  confirmLabel?: string;
}

/**
 * 2-tap inline destructive confirmation button:
 * First tap arms a compact danger confirmation pill that auto-disarms after 4.5s
 * or on Escape/Cancel, preventing accidental thumb deletions on mobile without
 * interrupting flow with blocking window.confirm alerts.
 */
export function ConfirmDeleteButton({
  onConfirm,
  disabled = false,
  ariaLabel,
  confirmLabel = "¿Eliminar?",
}: ConfirmDeleteButtonProps) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), AUTO_DISARM_MS);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setArmed(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [armed]);

  if (armed) {
    return (
      <div
        role="group"
        aria-label={`Confirmar: ${ariaLabel}`}
        className="inline-flex items-center gap-1 rounded-xl border border-danger-line bg-danger-soft px-1.5 py-0.5"
      >
        <button
          type="button"
          disabled={disabled || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm();
            } finally {
              setBusy(false);
              setArmed(false);
            }
          }}
          className="inline-flex min-h-9 sm:min-h-7 items-center rounded-lg px-2 text-[11px] font-semibold text-danger-text hover:bg-surface-raised transition cursor-pointer disabled:opacity-50"
        >
          {busy ? "…" : confirmLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setArmed(false)}
          aria-label="Cancelar eliminación"
          className="inline-flex min-h-9 min-w-9 sm:min-h-7 sm:min-w-7 items-center justify-center rounded-lg text-muted hover:text-ink transition cursor-pointer"
        >
          <X size={13} aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => setArmed(true)}
      aria-label={ariaLabel}
      title={ariaLabel}
      className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-danger-text transition cursor-pointer disabled:opacity-50"
    >
      <Trash2 size={14} aria-hidden="true" />
    </button>
  );
}
