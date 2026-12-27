"use client";

import { useEffect, useState } from "react";
import { Trash2, X } from "lucide-react";

export interface ConfirmDeleteButtonProps {
  onConfirm: () => Promise<void> | void;
  disabled?: boolean;
  ariaLabel: string;
  confirmLabel?: string;
}

/**
 * 2-tap inline destructive confirmation button (WCAG 2.2.1 compliant — no forced timeout):
 * First tap arms a compact confirmation group that stays open until the user confirms,
 * cancels with the X button, or presses Escape.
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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setArmed(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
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
          className="inline-flex min-h-11 sm:min-h-8 items-center rounded-lg px-2.5 text-xs font-semibold text-danger-text hover:bg-surface-raised transition cursor-pointer disabled:opacity-50"
        >
          {busy ? "…" : confirmLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setArmed(false)}
          aria-label="Cancelar eliminación"
          className="inline-flex min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 items-center justify-center rounded-lg text-muted hover:text-ink transition cursor-pointer"
        >
          <X size={14} aria-hidden="true" />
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
