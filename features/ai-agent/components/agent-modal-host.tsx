"use client";

import { useCallback, useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useMobileKeyboardViewport } from "../hooks/use-mobile-keyboard-viewport";
import { HummingbirdMascot } from "./hummingbird-mascot";

export interface AgentModalHostProps {
  isOpen: boolean;
  /** Controlled by parent on first open so chat lazy-mounts once and retains history. */
  hasOpened: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  headerActions?: ReactNode;
  children: (state: { isOpen: boolean }) => ReactNode;
}

/**
 * 60fps native `<dialog>` host for Bosque's conversational AI assistant:
 * - Centered on both desktop and mobile viewports (`fixed inset-0 m-auto`).
 * - Lazy-mounts on first open (`hasOpened`), then preserves conversation when minimized.
 * - Direct DOM `translate3d` swipe-down (zero React state updates per frame).
 * - Separate header drag + body pull-down when `scrollTop <= 1` on `[data-sheet-scroll]`.
 */
export function AgentModalHost({
  isOpen,
  hasOpened,
  onClose,
  title = "Colibrí",
  subtitle = "Asistente de voz y capturas",
  headerActions,
  children,
}: AgentModalHostProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ignoreNextCancelRef = useRef(false);
  const ignoreCancelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDismissingRef = useRef(false);
  const suppressHandleClickRef = useRef(false);

  const headerDragRef = useRef<{
    pointerId: number | null;
    startY: number;
    startTime: number;
    deltaY: number;
    active: boolean;
  }>({ pointerId: null, startY: 0, startTime: 0, deltaY: 0, active: false });

  const bodyPullRef = useRef<{
    armed: boolean;
    active: boolean;
    startY: number;
    startX: number;
    startTime: number;
    deltaY: number;
    scrollEl: HTMLElement | null;
  }>({
    armed: false,
    active: false,
    startY: 0,
    startX: 0,
    startTime: 0,
    deltaY: 0,
    scrollEl: null,
  });

  const headingId = useId();
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Synchronize mobile <dialog> bounds with visualViewport so the virtual keyboard never covers ChatComposer
  useMobileKeyboardViewport({
    ref: dialogRef,
    active: isOpen,
    variant: "sheet",
  });
  const clearDialogDragStyles = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.style.transform = "";
    dialog.style.opacity = "";
    dialog.style.transition = "";
  }, []);

  const closeImmediately = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    isDismissingRef.current = false;
    suppressHandleClickRef.current = false;
    clearDialogDragStyles();
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
    onClose();
  }, [clearDialogDragStyles, onClose]);

  const animateDismiss = useCallback(() => {
    const dialog = dialogRef.current;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!dialog || !dialog.open || prefersReducedMotion) {
      closeImmediately();
      return;
    }
    if (isDismissingRef.current) return;
    isDismissingRef.current = true;
    dialog.style.transition =
      "transform 170ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms ease";
    dialog.style.transform = "translate3d(0, 24px, 0) scale(0.96)";
    dialog.style.opacity = "0";
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      isDismissingRef.current = false;
      if (dialog.open) dialog.close();
      clearDialogDragStyles();
      onClose();
    }, 175);
  }, [clearDialogDragStyles, closeImmediately, onClose]);

  const snapBack = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.style.transition =
      "transform 190ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease";
    dialog.style.transform = "translate3d(0, 0, 0)";
    dialog.style.opacity = "1";
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      clearDialogDragStyles();
    }, 200);
  }, [clearDialogDragStyles]);

  const applyDragOffset = useCallback((deltaY: number) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const clamped = Math.max(0, deltaY);
    dialog.style.transition = "none";
    dialog.style.transform = `translate3d(0, ${clamped}px, 0)`;
    dialog.style.opacity = String(Math.max(0.45, 1 - clamped / 540));
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    let focusRaf: number | null = null;

    if (isOpen) {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      isDismissingRef.current = false;
      clearDialogDragStyles();
      if (!dialog.open) {
        previousFocusRef.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        dialog.showModal();
      }

      // Immediately move focus off the drag-handle/close buttons onto the heading,
      // then focus the chat composer textarea on desktop (>= 1024px) once mounted.
      headingRef.current?.focus({ preventScroll: true });
      focusRaf = window.requestAnimationFrame(() => {
        if (!dialog.open) return;
        if (window.innerWidth >= 1024) {
          const composer = dialog.querySelector<HTMLTextAreaElement>(
            "[data-chat-composer], textarea"
          );
          if (composer) {
            composer.focus({ preventScroll: true });
            return;
          }
        }
        headingRef.current?.focus({ preventScroll: true });
      });
    } else if (dialog.open && !isDismissingRef.current) {
      dialog.close();
      clearDialogDragStyles();
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && prev.isConnected) {
        window.requestAnimationFrame(() => prev.focus({ preventScroll: true }));
      }
    }

    return () => {
      if (focusRaf !== null) window.cancelAnimationFrame(focusRaf);
    };
  }, [clearDialogDragStyles, isOpen]);

  // Guard Escape when an inner popover or nested native <dialog> (e.g. lightbox) is open.
  useEffect(() => {
    if (!isOpen) return;
    const onWindowKeyDownCapture = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const dialog = dialogRef.current;
      if (!dialog || !dialog.open) return;
      const hasActiveInnerLayer = Boolean(
        dialog.querySelector("dialog[open], [data-inner-popover-open='true']")
      );
      if (e.defaultPrevented || hasActiveInnerLayer) {
        ignoreNextCancelRef.current = true;
        if (ignoreCancelTimerRef.current) {
          clearTimeout(ignoreCancelTimerRef.current);
        }
        ignoreCancelTimerRef.current = setTimeout(() => {
          ignoreNextCancelRef.current = false;
          ignoreCancelTimerRef.current = null;
        }, 150);
      }
    };
    window.addEventListener("keydown", onWindowKeyDownCapture, true);
    return () => {
      window.removeEventListener("keydown", onWindowKeyDownCapture, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onBlur = () => {
      if (headerDragRef.current.active || bodyPullRef.current.active) {
        headerDragRef.current.active = false;
        headerDragRef.current.pointerId = null;
        bodyPullRef.current.armed = false;
        bodyPullRef.current.active = false;
        snapBack();
      }
    };
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("blur", onBlur);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      if (ignoreCancelTimerRef.current) clearTimeout(ignoreCancelTimerRef.current);
    };
  }, [isOpen, snapBack]);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button:not([data-sheet-handle]), input, select, a")) return;
    headerDragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startTime: performance.now(),
      deltaY: 0,
      active: true,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = headerDragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    const deltaY = Math.max(0, e.clientY - drag.startY);
    drag.deltaY = deltaY;
    if (deltaY > 3) applyDragOffset(deltaY);
  };

  const finishHeaderDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = headerDragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    drag.active = false;
    drag.pointerId = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const elapsed = Math.max(1, performance.now() - drag.startTime);
    const velocity = drag.deltaY / elapsed;
    if (drag.deltaY > 3) suppressHandleClickRef.current = true;
    if (drag.deltaY > 80 || (drag.deltaY > 32 && velocity > 0.35)) {
      animateDismiss();
    } else if (drag.deltaY > 3) {
      snapBack();
    }
  };

  const handleDialogTouchStart = (e: React.TouchEvent<HTMLDialogElement>) => {
    if (e.touches.length !== 1) return;
    const dialog = dialogRef.current;
    if (!dialog || dialog.dataset.keyboardOpen === "true") return;
    const target = e.target as HTMLElement;
    if (
      target.closest(
        "[data-sheet-header], [data-voice-control], form, input, select, textarea, button"
      )
    ) {
      return;
    }
    const scrollEl =
      dialog.querySelector<HTMLElement>("[data-sheet-scroll]") ?? dialog;
    if (scrollEl.scrollTop > 1) return;
    const touch = e.touches[0]!;
    bodyPullRef.current = {
      armed: true,
      active: false,
      startY: touch.clientY,
      startX: touch.clientX,
      startTime: performance.now(),
      deltaY: 0,
      scrollEl,
    };
  };

  const handleDialogTouchMove = (e: React.TouchEvent<HTMLDialogElement>) => {
    const pull = bodyPullRef.current;
    if (!pull.armed || e.touches.length !== 1) return;
    const touch = e.touches[0]!;
    const dy = touch.clientY - pull.startY;
    const dx = Math.abs(touch.clientX - pull.startX);

    if (!pull.active) {
      if (dy < -4 || dx > Math.abs(dy)) {
        pull.armed = false;
        return;
      }
      if (dy > 10 && (pull.scrollEl?.scrollTop ?? 0) <= 1) {
        pull.active = true;
      } else {
        return;
      }
    }

    const clamped = Math.max(0, dy);
    pull.deltaY = clamped;
    applyDragOffset(clamped);
  };

  const finishBodyPull = () => {
    const pull = bodyPullRef.current;
    if (!pull.armed && !pull.active) return;
    const wasActive = pull.active;
    const deltaY = pull.deltaY;
    const elapsed = Math.max(1, performance.now() - pull.startTime);
    pull.armed = false;
    pull.active = false;
    pull.deltaY = 0;
    pull.scrollEl = null;

    if (!wasActive) return;
    const velocity = deltaY / elapsed;
    if (deltaY > 85 || (deltaY > 36 && velocity > 0.38)) {
      animateDismiss();
    } else {
      snapBack();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        const hasActiveInnerLayer = Boolean(
          dialogRef.current?.querySelector(
            "dialog[open], [data-inner-popover-open='true']"
          )
        );
        if (e.defaultPrevented || ignoreNextCancelRef.current || hasActiveInnerLayer) {
          e.preventDefault();
          ignoreNextCancelRef.current = false;
          return;
        }
        e.preventDefault();
        closeImmediately();
      }}
      onClose={(e) => {
        if (e.target !== e.currentTarget) return;
        isDismissingRef.current = false;
        clearDialogDragStyles();
        const prev = previousFocusRef.current;
        previousFocusRef.current = null;
        onClose();
        if (prev && prev.isConnected) {
          window.requestAnimationFrame(() => prev.focus({ preventScroll: true }));
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) animateDismiss();
      }}
      onTouchStart={handleDialogTouchStart}
      onTouchMove={handleDialogTouchMove}
      onTouchEnd={finishBodyPull}
      onTouchCancel={finishBodyPull}
      className="fixed inset-x-0 bottom-0 top-auto m-0 h-[92dvh] max-h-[92dvh] w-full max-w-none sm:inset-0 sm:m-auto sm:h-[min(85dvh,45rem)] sm:w-[min(calc(100%-1.25rem),36rem)] flex-col overflow-hidden rounded-t-3xl rounded-b-none sm:rounded-3xl border border-line bg-canvas p-0 text-ink shadow-2xl overscroll-contain backdrop:bg-scrim open:flex [&:not([open])]:hidden"
    >
      <div
        data-sheet-header
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={finishHeaderDrag}
        onPointerCancel={finishHeaderDrag}
        onLostPointerCapture={finishHeaderDrag}
        className="sticky top-0 z-10 touch-none select-none border-b border-line bg-surface-raised/95 px-4 pt-1.5 pb-2.5"
      >
        <button
          type="button"
          data-sheet-handle
          onClick={() => {
            if (suppressHandleClickRef.current) {
              suppressHandleClickRef.current = false;
              return;
            }
            animateDismiss();
          }}
          aria-label="Desliza hacia abajo o toca para minimizar"
          className="mx-auto flex min-h-9 w-28 cursor-grab items-center justify-center py-2 active:cursor-grabbing"
        >
          <span className="h-1.5 w-11 rounded-full bg-subtle/40" />
        </button>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-primary/35 bg-surface-soft">
              <HummingbirdMascot size={28} animated={false} facing="right" />
            </span>
            <div className="min-w-0">
              <h2
                id={headingId}
                ref={headingRef}
                data-agent-modal-heading
                tabIndex={-1}
                className="text-sm sm:text-base font-bold tracking-tight text-ink truncate focus:outline-none"
              >
                {title}
              </h2>
              <p className="text-[11px] text-subtle truncate">{subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={closeImmediately}
              aria-label="Cerrar asistente"
              className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface-soft text-muted transition hover:text-ink"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {hasOpened ? children({ isOpen }) : null}
      </div>
    </dialog>
  );
}
