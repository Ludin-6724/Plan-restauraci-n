"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Play, Sparkles, X } from "lucide-react";
import type { OnboardingGoal } from "@/features/finance/types";
import type { FinanceTabId } from "../../navigation";
import {
  getFeatureShowcaseById,
  type TourAnchorId,
} from "../../utils/feature-showcase";
import {
  buildTourStepsForViewport,
  type WelcomeTourStep,
} from "../../utils/welcome-tour-steps";
import { ColibriFeatureVideo } from "../showcase/ColibriFeatureVideo";

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function findVisibleTourAnchor(anchorId: TourAnchorId): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const candidates = document.querySelectorAll<HTMLElement>(
    `[data-tour="${anchorId}"]`
  );
  for (const el of candidates) {
    const rects = el.getClientRects();
    if (rects.length === 0) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width > 4 && rect.height > 4) {
      const style = window.getComputedStyle(el);
      if (style.visibility !== "hidden" && style.display !== "none") {
        return el;
      }
    }
  }
  return null;
}

function measureSpotlightRect(el: HTMLElement): SpotlightRect {
  const r = el.getBoundingClientRect();
  const pad = 6;
  return {
    top: Math.max(4, Math.round(r.top - pad)),
    left: Math.max(4, Math.round(r.left - pad)),
    width: Math.round(r.width + pad * 2),
    height: Math.round(r.height + pad * 2),
  };
}

export function TourSpotlight({
  goal = "explore",
  steps: explicitSteps,
  activeTab,
  onNavigateTab,
  onTryStepAction,
  onComplete,
  onSkip,
}: {
  goal?: OnboardingGoal;
  steps?: readonly WelcomeTourStep[];
  activeTab: FinanceTabId;
  onNavigateTab: (tab: FinanceTabId) => void;
  onTryStepAction?: (step: WelcomeTourStep) => void;
  onComplete: () => void;
  onSkip: () => void;
}) {
  const maskId = useId();
  const [stepIdx, setStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 1280,
    h: typeof window !== "undefined" ? window.innerHeight : 800,
  }));
  const [expandedVideoStepId, setExpandedVideoStepId] = useState<string | null>(
    null
  );
  const activeAnchorRef = useRef<HTMLElement | null>(null);

  const isMobileViewport = viewport.w < 1024;
  const steps = useMemo(
    () => explicitSteps ?? buildTourStepsForViewport(goal, isMobileViewport),
    [explicitSteps, goal, isMobileViewport]
  );

  const safeStepIdx = Math.min(stepIdx, Math.max(0, steps.length - 1));
  const step = steps[safeStepIdx] ?? steps[0]!;
  const isLastStep = safeStepIdx >= steps.length - 1;
  const videoShowcase = useMemo(
    () => (step.videoId ? getFeatureShowcaseById(step.videoId) : null),
    [step.videoId]
  );
  const showVideo = expandedVideoStepId === step.id && Boolean(videoShowcase);

  const syncMeasurements = useCallback(() => {
    if (typeof window === "undefined") return;
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    const current = findVisibleTourAnchor(step.anchor);
    activeAnchorRef.current = current;
    if (current) {
      setTargetRect(measureSpotlightRect(current));
    } else {
      setTargetRect(null);
    }
  }, [step.anchor]);

  const goToStep = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(steps.length - 1, nextIdx));
      const target = steps[clamped];
      setStepIdx(clamped);
      if (target?.route && target.route !== activeTab) {
        onNavigateTab(target.route);
      }
    },
    [activeTab, onNavigateTab, steps]
  );

  // Navigate to initial step's route on mount if different
  useEffect(() => {
    const firstRoute = steps[0]?.route;
    if (firstRoute && firstRoute !== activeTab) {
      onNavigateTab(firstRoute);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional one-time mount sync
  }, []);

  // Locate target anchor (with MutationObserver retry up to 1.5s for lazy tab transitions)
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;

    const tryAttach = (): boolean => {
      const found = findVisibleTourAnchor(step.anchor);
      if (!found) return false;
      activeAnchorRef.current = found;
      const rect = found.getBoundingClientRect();
      const outOfView =
        rect.top < 56 || rect.bottom > window.innerHeight - 72;
      if (outOfView) {
        const reduced = Boolean(
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        );
        found.scrollIntoView({
          behavior: reduced ? "auto" : "smooth",
          block: "center",
          inline: "nearest",
        });
      }
      setTargetRect(measureSpotlightRect(found));
      return true;
    };

    if (tryAttach()) {
      const raf = window.requestAnimationFrame(() => {
        if (!cancelled) syncMeasurements();
      });
      return () => {
        cancelled = true;
        window.cancelAnimationFrame(raf);
      };
    }

    const observer = new MutationObserver(() => {
      if (!cancelled && tryAttach()) {
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const timeout = window.setTimeout(() => {
      observer.disconnect();
      if (!cancelled) syncMeasurements();
    }, 1500);

    return () => {
      cancelled = true;
      observer.disconnect();
      window.clearTimeout(timeout);
    };
  }, [activeTab, step.anchor, step.id, syncMeasurements]);

  // Keep cutout synced across resize & scroll
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onScrollOrResize = () => syncMeasurements();
    window.addEventListener("resize", onScrollOrResize, { passive: true });
    window.addEventListener("scroll", onScrollOrResize, {
      passive: true,
      capture: true,
    });

    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && activeAnchorRef.current) {
      resizeObs = new ResizeObserver(onScrollOrResize);
      resizeObs.observe(activeAnchorRef.current);
    }

    return () => {
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
      resizeObs?.disconnect();
    };
  }, [step.id, syncMeasurements, targetRect]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onSkip();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (isLastStep) onComplete();
        else goToStep(safeStepIdx + 1);
      } else if (e.key === "ArrowLeft" && safeStepIdx > 0) {
        e.preventDefault();
        goToStep(safeStepIdx - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goToStep, isLastStep, onComplete, onSkip, safeStepIdx]);

  const popoverStyle = useMemo<React.CSSProperties>(() => {
    if (isMobileViewport || !targetRect) {
      const targetInLowerHalf =
        targetRect && targetRect.top + targetRect.height / 2 > viewport.h * 0.56;
      if (isMobileViewport) {
        const horiz = viewport.w >= 540 ? Math.round((viewport.w - 420) / 2) : 12;
        return targetInLowerHalf
          ? { top: 68, left: horiz, right: horiz }
          : { bottom: 88, left: horiz, right: horiz };
      }
      return {
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        width: 368,
      };
    }

    const cardWidth = 372;
    const gap = 14;
    // If target is inside left sidebar, place popover to the right of target
    if (targetRect.left + targetRect.width < 280 && viewport.w >= 1024) {
      const left = Math.min(
        viewport.w - cardWidth - 16,
        targetRect.left + targetRect.width + gap
      );
      const top = Math.max(16, Math.min(viewport.h - 300, targetRect.top));
      return { top, left, width: cardWidth };
    }

    // Otherwise place below target if room, else above
    const roomBelow = viewport.h - (targetRect.top + targetRect.height);
    const left = Math.max(
      16,
      Math.min(
        viewport.w - cardWidth - 16,
        targetRect.left + targetRect.width / 2 - cardWidth / 2
      )
    );
    if (roomBelow >= 260) {
      return {
        top: targetRect.top + targetRect.height + gap,
        left,
        width: cardWidth,
      };
    }
    return {
      bottom: Math.max(16, viewport.h - targetRect.top + gap),
      left,
      width: cardWidth,
    };
  }, [isMobileViewport, targetRect, viewport.h, viewport.w]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[75] pointer-events-none">
      {/* SVG Spotlight Mask (lets user see and click the highlighted area) */}
      <svg
        aria-hidden="true"
        className="fixed inset-0 h-full w-full pointer-events-none"
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {targetRect && (
              <rect
                x={targetRect.left}
                y={targetRect.top}
                width={targetRect.width}
                height={targetRect.height}
                rx="14"
                ry="14"
                fill="black"
              />
            )}
          </mask>
        </defs>

        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          mask={`url(#${maskId})`}
          style={{ fill: "var(--overlay-scrim)" }}
        />

        {targetRect && (
          <rect
            x={targetRect.left}
            y={targetRect.top}
            width={targetRect.width}
            height={targetRect.height}
            rx="14"
            ry="14"
            fill="none"
            strokeWidth="2"
            style={{ stroke: "var(--primary)" }}
          />
        )}
      </svg>

      {/* Interactive Popover Card */}
      <div
        role="dialog"
        aria-modal="false"
        aria-labelledby="colibri-spotlight-step-title"
        style={popoverStyle}
        className="fixed z-[76] pointer-events-auto rounded-2xl border border-line-strong bg-surface-raised p-4 shadow-xl space-y-3 max-h-[78dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <span
            aria-live="polite"
            className="rounded-full border border-line bg-surface-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink tabular-nums"
          >
            Paso {safeStepIdx + 1} de {steps.length}
          </span>
          <button
            type="button"
            onClick={onSkip}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
          >
            <span>Saltar</span>
            <X size={13} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-1.5">
          <h3
            id="colibri-spotlight-step-title"
            className="text-sm sm:text-base font-semibold tracking-tight text-ink"
          >
            {step.title}
          </h3>
          <p className="text-xs sm:text-[13px] text-muted leading-relaxed">
            {step.body}
          </p>
        </div>

        {(videoShowcase || (step.tryIt && onTryStepAction)) && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {step.tryIt && onTryStepAction && (
                <button
                  type="button"
                  onClick={() => onTryStepAction(step)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
                >
                  <Sparkles size={12} aria-hidden="true" />
                  <span>Probar ahora: {step.tryIt.label}</span>
                </button>
              )}

              {videoShowcase && (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedVideoStepId((prev) =>
                      prev === step.id ? null : step.id
                    )
                  }
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink hover:border-line-strong transition cursor-pointer"
                >
                  <Play
                    size={12}
                    className="text-primary-bright"
                    aria-hidden="true"
                  />
                  <span>
                    {showVideo
                      ? "Ocultar video"
                      : `Ver video (${videoShowcase.video.durationSec}s)`}
                  </span>
                </button>
              )}
            </div>

            {showVideo && videoShowcase && (
              <ColibriFeatureVideo
                video={videoShowcase.video}
                title={videoShowcase.title}
                mode={videoShowcase.mode}
                fallbackBadge={videoShowcase.previewBadge}
                fallbackPhrase={videoShowcase.examplePhrase}
                fallbackResult={videoShowcase.previewResult}
                compact
              />
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5">
          <button
            type="button"
            disabled={safeStepIdx === 0}
            onClick={() => goToStep(safeStepIdx - 1)}
            className="btn-secondary min-h-10 px-3 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span>Atrás</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (isLastStep) onComplete();
              else goToStep(safeStepIdx + 1);
            }}
            className="btn-primary min-h-10 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span>{isLastStep ? "Probar mi primer registro" : "Siguiente"}</span>
            <ArrowRight size={13} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
