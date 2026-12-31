"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

export type SlideSheetProps = {
  open: boolean;
  title: string;
  subtitle?: ReactNode;
  ariaLabel?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** When true the sheet is only rendered below the lg breakpoint. */
  mobileOnly?: boolean;
};

/** Bottom sheet on mobile, right-side drawer on desktop. */
export function SlideSheet({
  open,
  title,
  subtitle,
  ariaLabel,
  onClose,
  children,
  footer,
  mobileOnly,
}: SlideSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={`mobile-sheet-layer fixed inset-x-0 top-0 z-[70] flex flex-col justify-end pointer-events-none lg:!bottom-0 lg:flex-row ${
        mobileOnly ? "lg:hidden" : ""
      }`}
    >
      <button
        type="button"
        className="absolute inset-0 bg-scrim pointer-events-auto"
        aria-label="Cerrar"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel ?? title}
        className="relative mobile-sheet w-full max-w-full overflow-hidden flex flex-col rounded-t-3xl border border-line shadow-2xl pointer-events-auto lg:ml-auto lg:h-full lg:!max-h-none lg:w-[min(36rem,100%)] lg:rounded-none lg:rounded-l-3xl"
      >
        <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-2.5 border-b border-line shrink-0">
          <div className="min-w-0">
            <p className="text-base font-semibold text-ink truncate">{title}</p>
            {subtitle && <div className="text-xs text-primary-bright truncate">{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-full bg-surface-soft text-muted hover:bg-hover hover:text-ink transition-colors shrink-0"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain px-4 py-3 pb-5 space-y-3 touch-pan-y">
          {children}
        </div>
        {footer && <div className="shrink-0 border-t border-line px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}
