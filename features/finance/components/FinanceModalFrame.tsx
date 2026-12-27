"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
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
 * Unified accessible native `<dialog>` frame shared across all Finance & Colibrí SaaS modals:
 * - Native top-layer `.showModal()` traps keyboard Tab focus and isolates stacked modals on Escape
 * - Moves initial focus inside the dialog and restores focus to the triggering element on close
 * - Uses `aria-labelledby` linked to the visible heading (falls back to `ariaLabel` if provided)
 * - Backdrop click closes without placing an invisible focusable scrim button in Tab order
 * - Reference-counted body scroll lock + `overscroll-contain` + safe-area bottom inset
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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const onCloseRef = useRef(onClose);
  const headingId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    acquireBodyScrollLock();

    if (dialog && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute("open", "");
      }
    }

    const focusRaf = window.requestAnimationFrame(() => {
      if (!dialog) return;
      const firstInput = dialog.querySelector<HTMLElement>(
        "[data-autofocus], input:not([type='hidden']):not([disabled]), select:not([disabled]), textarea:not([disabled])"
      );
      if (firstInput && window.innerWidth >= 1024) {
        firstInput.focus({ preventScroll: true });
      } else {
        headingRef.current?.focus({ preventScroll: true });
      }
    });

    return () => {
      window.cancelAnimationFrame(focusRaf);
      if (dialog?.open) {
        try {
          dialog.close();
        } catch {
          /* ignore already closed */
        }
      }
      releaseBodyScrollLock();
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, []);

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current) {
      onCloseRef.current();
    }
  };

  const handleCancel = (e: React.SyntheticEvent<HTMLDialogElement>) => {
    if (e.target !== dialogRef.current) return;
    e.preventDefault();
    onCloseRef.current();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={ariaLabel ? undefined : headingId}
      aria-label={ariaLabel}
      onCancel={handleCancel}
      onClick={handleBackdropClick}
      className="fixed inset-0 m-0 h-[100dvh] w-[100vw] max-h-none max-w-none bg-transparent p-0 text-ink backdrop:bg-scrim open:flex items-end justify-center sm:items-center sm:p-4 [&:not([open])]:hidden"
    >
      {stickyLayout ? (
        <div
          className={`relative w-full ${maxWidthClass} max-h-[92dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-line bg-surface-raised shadow-2xl`}
        >
          <div className="shrink-0 flex items-start justify-between gap-2 border-b border-line px-5 pt-4 pb-3">
            <div className="min-w-0">
              <h2
                id={headingId}
                ref={headingRef}
                tabIndex={-1}
                className="text-base font-semibold text-ink focus:outline-none"
              >
                {title}
              </h2>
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
      ) : (
        <div
          className={`relative w-full ${maxWidthClass} max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-2xl border border-line bg-surface-raised p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl space-y-4`}
        >
          <div className="flex items-start justify-between gap-2 border-b border-line pb-3">
            <div className="min-w-0">
              <h2
                id={headingId}
                ref={headingRef}
                tabIndex={-1}
                className="text-base font-semibold text-ink focus:outline-none"
              >
                {title}
              </h2>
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
          {footer && (
            <div className="border-t border-line pt-3">{footer}</div>
          )}
        </div>
      )}
    </dialog>
  );
}
