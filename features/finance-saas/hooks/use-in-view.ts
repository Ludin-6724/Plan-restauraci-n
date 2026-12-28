"use client";

import { useEffect, useRef, useState } from "react";

export interface UseInViewOptions {
  threshold?: number;
  rootMargin?: string;
  /** When true, stays true after entering the viewport the first time. */
  once?: boolean;
  /** Initial state prior to observer mount (defaults to true so SSR/first paint never hides content). */
  initialInView?: boolean;
}

/**
 * Lightweight IntersectionObserver + Page Visibility hook.
 * When `once` is false (default), returns false whenever the element scrolls
 * offscreen OR the browser tab is hidden so continuous CSS animations pause cleanly.
 */
export function useInView<T extends HTMLElement = HTMLDivElement>({
  threshold = 0.2,
  rootMargin = "0px",
  once = false,
  initialInView = true,
}: UseInViewOptions = {}) {
  const ref = useRef<T | null>(null);
  const [intersecting, setIntersecting] = useState(initialInView);
  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let disconnected = false;
    let observer: IntersectionObserver | null = null;

    const cleanup = () => {
      if (disconnected) return;
      disconnected = true;
      observer?.disconnect();
      window.removeEventListener("scroll", checkViewport);
      window.removeEventListener("resize", checkViewport);
    };

    const checkViewport = () => {
      if (disconnected) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight;
      if (vh <= 0 || rect.height <= 0) return;
      const visiblePx = Math.min(rect.bottom, vh) - Math.max(rect.top, 0);
      const ratio = Math.max(0, visiblePx) / rect.height;
      const nowInView = threshold <= 0 ? visiblePx > 0 : ratio >= threshold;
      if (nowInView) {
        setIntersecting(true);
        if (once) cleanup();
      } else if (!once) {
        setIntersecting(false);
      }
    };

    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry || disconnected) return;
          if (entry.isIntersecting) {
            setIntersecting(true);
            if (once) cleanup();
          } else if (!once) {
            setIntersecting(false);
          }
        },
        { threshold, rootMargin }
      );
      observer.observe(el);
    }

    checkViewport();
    window.addEventListener("scroll", checkViewport, { passive: true });
    window.addEventListener("resize", checkViewport, { passive: true });

    return cleanup;
  }, [once, rootMargin, threshold]);

  useEffect(() => {
    if (once || typeof document === "undefined") return;
    const onVis = () => {
      setTabVisible(document.visibilityState !== "hidden");
    };
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [once]);

  const inView = once ? intersecting : intersecting && tabVisible;
  return { ref, inView };
}
