"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import { computeMobileKeyboardViewport } from "../utils/mobile-viewport-layout";

export interface UseMobileKeyboardViewportOptions {
  /** Target container element (`<dialog>` for sheet or root `<div>` for fullscreen). */
  ref: RefObject<HTMLElement | null>;
  /** Only subscribe while the view/modal is active. */
  active: boolean;
  /** `"sheet"` adjusts a fixed bottom `<dialog>`; `"fullscreen"` adjusts a 100dvh container. */
  variant: "sheet" | "fullscreen";
  /** Optional edge-triggered callback fired only when keyboard open state changes. */
  onKeyboardOpenChange?: (open: boolean) => void;
}

function clearSheetKeyboardStyles(el: HTMLElement) {
  delete el.dataset.keyboardOpen;
  el.style.top = "";
  el.style.bottom = "";
  el.style.height = "";
  el.style.maxHeight = "";
  el.style.borderRadius = "";
}

function clearFullscreenKeyboardStyles(el: HTMLElement) {
  delete el.dataset.keyboardOpen;
  el.style.height = "";
  el.style.maxHeight = "";
  el.style.transform = "";
}

/**
 * Zero-re-render `window.visualViewport` synchronizer for mobile Colibrí chat hosts.
 * Keeps the composer cleanly above the software keyboard on iOS Safari, iOS PWA,
 * and Android Chrome without triggering React renders on viewport animation frames.
 */
export function useMobileKeyboardViewport({
  ref,
  active,
  variant,
  onKeyboardOpenChange,
}: UseMobileKeyboardViewportOptions) {
  const baselineHeightRef = useRef<number>(0);
  const lastOrientationWidthRef = useRef<number>(0);
  const lastKeyboardOpenRef = useRef<boolean>(false);
  const rafIdRef = useRef<number | null>(null);
  const onKeyboardOpenChangeRef = useRef(onKeyboardOpenChange);

  useEffect(() => {
    onKeyboardOpenChangeRef.current = onKeyboardOpenChange;
  }, [onKeyboardOpenChange]);

  const applyNow = useCallback(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined") return;

    const vv = window.visualViewport;
    const layoutHeight = window.innerHeight;
    const viewportHeight = vv?.height ?? layoutHeight;
    const viewportOffsetTop = vv?.offsetTop ?? 0;
    const viewportWidth = vv?.width ?? window.innerWidth;

    // Reset baseline when screen width changes significantly (orientation or window resize)
    if (
      lastOrientationWidthRef.current === 0 ||
      Math.abs(viewportWidth - lastOrientationWidthRef.current) > 40
    ) {
      lastOrientationWidthRef.current = viewportWidth;
      baselineHeightRef.current = Math.max(layoutHeight, viewportHeight);
    } else if (layoutHeight > baselineHeightRef.current) {
      baselineHeightRef.current = layoutHeight;
    }

    const state = computeMobileKeyboardViewport({
      baselineHeight: baselineHeightRef.current,
      layoutHeight,
      viewportHeight,
      viewportOffsetTop,
      viewportWidth,
    });

    if (variant === "sheet") {
      if (state.keyboardOpen) {
        el.dataset.keyboardOpen = "true";
        el.style.top = `${state.topPx}px`;
        el.style.bottom = "auto";
        el.style.height = `${state.heightPx}px`;
        el.style.maxHeight = `${state.heightPx}px`;
        el.style.borderRadius = "0px";
      } else {
        clearSheetKeyboardStyles(el);
      }
    } else {
      if (state.keyboardOpen) {
        el.dataset.keyboardOpen = "true";
        el.style.height = `${state.heightPx}px`;
        el.style.maxHeight = `${state.heightPx}px`;
        el.style.transform =
          state.topPx > 0 ? `translate3d(0, ${state.topPx}px, 0)` : "";
      } else {
        clearFullscreenKeyboardStyles(el);
      }
    }

    if (state.keyboardOpen !== lastKeyboardOpenRef.current) {
      lastKeyboardOpenRef.current = state.keyboardOpen;
      onKeyboardOpenChangeRef.current?.(state.keyboardOpen);
    }
  }, [ref, variant]);

  const scheduleSync = useCallback(() => {
    if (typeof window === "undefined") return;
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      applyNow();
    });
  }, [applyNow]);

  useEffect(() => {
    const el = ref.current;
    if (!active) {
      if (el) {
        if (variant === "sheet") clearSheetKeyboardStyles(el);
        else clearFullscreenKeyboardStyles(el);
      }
      if (lastKeyboardOpenRef.current) {
        lastKeyboardOpenRef.current = false;
        onKeyboardOpenChangeRef.current?.(false);
      }
      return;
    }

    baselineHeightRef.current = Math.max(
      window.innerHeight,
      window.visualViewport?.height ?? window.innerHeight
    );
    lastOrientationWidthRef.current =
      window.visualViewport?.width ?? window.innerWidth;

    applyNow();

    const vv = window.visualViewport;
    let focusResyncTimerA: number | null = null;
    let focusResyncTimerB: number | null = null;

    const clearFocusTimers = () => {
      if (focusResyncTimerA !== null) {
        window.clearTimeout(focusResyncTimerA);
        focusResyncTimerA = null;
      }
      if (focusResyncTimerB !== null) {
        window.clearTimeout(focusResyncTimerB);
        focusResyncTimerB = null;
      }
    };

    // iOS Safari can fire the first visualViewport resize late after focusing an input
    const onFocusChange = () => {
      scheduleSync();
      clearFocusTimers();
      focusResyncTimerA = window.setTimeout(scheduleSync, 140);
      focusResyncTimerB = window.setTimeout(scheduleSync, 340);
    };

    const onOrientationChange = () => {
      baselineHeightRef.current = 0;
      lastOrientationWidthRef.current = 0;
      scheduleSync();
    };

    vv?.addEventListener("resize", scheduleSync);
    vv?.addEventListener("scroll", scheduleSync);
    window.addEventListener("resize", scheduleSync);
    window.addEventListener("orientationchange", onOrientationChange);
    el?.addEventListener("focusin", onFocusChange);
    el?.addEventListener("focusout", onFocusChange);

    return () => {
      clearFocusTimers();
      vv?.removeEventListener("resize", scheduleSync);
      vv?.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
      window.removeEventListener("orientationchange", onOrientationChange);
      el?.removeEventListener("focusin", onFocusChange);
      el?.removeEventListener("focusout", onFocusChange);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (el) {
        if (variant === "sheet") clearSheetKeyboardStyles(el);
        else clearFullscreenKeyboardStyles(el);
      }
      if (lastKeyboardOpenRef.current) {
        lastKeyboardOpenRef.current = false;
        onKeyboardOpenChangeRef.current?.(false);
      }
    };
  }, [active, applyNow, ref, scheduleSync, variant]);

  return { sync: scheduleSync };
}
