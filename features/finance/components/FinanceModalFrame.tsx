"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

let openModalCount = 0;
let previousBodyOverflow = "";

function acquireBodyScrollLock() {
  if (typeof document === "undefined") return;
  if (openModalCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  openModalCount += 1;
}

function releaseBodyScrollLock() {
  if (typeof document === "undefined") return;
  openModalCount = Math.max(0, openModalCount - 1);
  if (openModalCount === 0) {
    document.body.style.overflow = previousBodyOverflow;
  }
}

export interface FinanceModalFrameProps {
  title: ReactNode;
  ariaLabel?: string;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxWidthClass?: string;
  /** When true, header stays pinned and body scrolls internally (ideal for long modals). */
  stickyLayout?: boolean;
}

/**
 * Unified accessible dialog frame shared across all Finance modals:
 * - Closes on Escape and backdrop click
 * - Reference-counted body scroll lock (safe for nested/stacked modals)
 * - overscroll-contain + safe-area bottom inset
 * - Consistent surface-raised background across all themes + 44px touch close button
 */
export function FinanceModalFrame({
  title,
  ariaLabel,
  subtitle,
  onClose,
  children,
  footer,
  maxWidthClass = "max-w-lg",
  stickyLayout = false,
}: FinanceModalFrameProps) {
  useEffect(() => {
    acquireBodyScrollLock();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      releaseBodyScrollLock();
    };
  }, [onClose]);

  const resolvedAriaLabel =
    ariaLabel ?? (typeof title === "string" ? title : "Ventana de finanzas");

  if (stickyLayout) {
    return (
      <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4">
        <button
          type="button"
          aria-label="Cerrar"
          onClick={onClose}
          className="absolute inset-0 bg-scrim backdrop-blur-[2px]"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label={resolvedAriaLabel}
          className={`relative z-10 w-full ${maxWidthClass} max-h-[92dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-line bg-surface-raised shadow-2xl`}
        >
          <div className="shrink-0 flex items-start justify-between gap-2 border-b border-line px-5 pt-4 pb-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-ink">{title}</h3>
              {subtitle && (
                <p className="text-xs text-subtle mt-0.5 leading-relaxed">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ventana"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl bg-surface-soft text-muted hover:text-ink transition cursor-pointer"
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {children}
          </div>
          {footer && (
            <div className="shrink-0 border-t border-line bg-surface-raised px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {footer}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Cerrar"
        onClick={onClose}
        className="absolute inset-0 bg-scrim backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={resolvedAriaLabel}
        className={`relative z-10 w-full ${maxWidthClass} max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-2xl border border-line bg-surface-raised p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl space-y-4`}
      >
        <div className="flex items-start justify-between gap-2 border-b border-line pb-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-ink">{title}</h3>
            {subtitle && (
              <p className="text-xs text-subtle mt-0.5 leading-relaxed">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl bg-surface-soft text-muted hover:text-ink transition cursor-pointer"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
