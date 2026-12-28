"use client";

import { useEffect, useState } from "react";
import { interpolateAmount } from "../utils/count-up";

export function useCountUp({
  to,
  from = 0,
  durationMs = 780,
  delayMs = 0,
  active = true,
}: {
  to: number;
  from?: number;
  durationMs?: number;
  delayMs?: number;
  active?: boolean;
}): number {
  const [value, setValue] = useState<number>(to);

  useEffect(() => {
    if (!active || typeof window === "undefined") return;

    const prefersReduced = Boolean(
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    );
    if (prefersReduced || durationMs <= 0) {
      return;
    }

    let rafId = 0;
    let delayTimer: number | null = null;
    let startTs: number | null = null;

    const startCounting = () => {
      rafId = window.requestAnimationFrame(step);
    };

    const step = (now: number) => {
      if (startTs === null) startTs = now;
      const elapsed = now - startTs;
      const progress = Math.min(1, elapsed / durationMs);
      setValue(interpolateAmount(from, to, progress));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    // Prime at `from` on next frame so delayed bloom reveals never flash `to` before counting up
    const primeId = window.requestAnimationFrame(() => {
      setValue(from);
      if (delayMs > 0) {
        delayTimer = window.setTimeout(startCounting, delayMs);
      } else {
        startCounting();
      }
    });

    return () => {
      window.cancelAnimationFrame(primeId);
      if (delayTimer !== null) window.clearTimeout(delayTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [active, delayMs, durationMs, from, to]);

  return value;
}
