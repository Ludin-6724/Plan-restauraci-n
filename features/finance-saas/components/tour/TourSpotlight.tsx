"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  Lightbulb,
  Play,
  Sparkles,
  X,
} from "lucide-react";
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
  isModuleBand: boolean;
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
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;

  const rawTop = Math.max(8, Math.round(r.top - pad));
  const rawLeft = Math.max(8, Math.round(r.left - pad));
  const rawWidth = Math.min(vw - rawLeft - 8, Math.round(r.width + pad * 2));
  const rawHeight = Math.round(r.height + pad * 2);

  // Clamp tall page-level hub containers to a clean top header band so the user
  // sees the real module controls while keeping ample room for the tour popover.
  const isModuleBand = rawHeight > Math.round(vh * 0.44);
  const maxBandHeight = Math.max(140, Math.min(230, Math.round(vh * 0.32)));
  const clampedHeight = isModuleBand
    ? Math.min(rawHeight, maxBandHeight)
    : Math.min(rawHeight, Math.max(56, vh - rawTop - 16));

  return {
    top: rawTop,
    left: rawLeft,
    width: Math.max(40, rawWidth),
    height: Math.max(40, clampedHeight),
    isModuleBand,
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

  const syncMeasurements = useCallback(
    (allowFallback = true) => {
      if (typeof window === "undefined") return;
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      const primary = findVisibleTourAnchor(step.anchor);
      const resolved =
        primary ??
        (allowFallback && step.fallbackAnchor
          ? findVisibleTourAnchor(step.fallbackAnchor)
          : null);
      activeAnchorRef.current = resolved;
      if (resolved) {
        setTargetRect(measureSpotlightRect(resolved));
      } else {
        setTargetRect(null);
      }
    },
    [step.anchor, step.fallbackAnchor]
  );

  const goToStep = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(steps.length - 1, nextIdx));
      const target = steps[clamped];
      setExpandedVideoStepId(null);
      setStepIdx(clamped);
      if (target?.route && target.route !== activeTab) {
        onNavigateTab(target.route);
      }
    },
    [activeTab, onNavigateTab, steps]
  );

  // Navigate to initial step's route on mount and pre-warm lazy Calendar chunk so Step 5 has no skeleton flash
  useEffect(() => {
    const firstRoute = steps[0]?.route;
    if (firstRoute && firstRoute !== activeTab) {
      onNavigateTab(firstRoute);
    }
    void import("@/features/calendar/components/CalendarWorkspace").catch(
      () => {}
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional one-time mount sync
  }, []);

  // Locate primary anchor first (watching lazy tab renders up to 1.2s before falling back to nav anchor)
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;

    const attachElement = (found: HTMLElement) => {
      activeAnchorRef.current = found;
      const rect = found.getBoundingClientRect();
      const isTallModule = rect.height > window.innerHeight * 0.44;
      const outOfView = isTallModule
        ? rect.top < 48 || rect.top > window.innerHeight * 0.45
        : rect.top < 56 || rect.bottom > window.innerHeight - 72;

      if (outOfView) {
        const reduced = Boolean(
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        );
        found.scrollIntoView({
          behavior: reduced ? "auto" : "smooth",
          block: isTallModule ? "start" : "center",
          inline: "nearest",
        });
      }
      setTargetRect(measureSpotlightRect(found));
    };

    const tryAttachPrimary = (): boolean => {
      const found = findVisibleTourAnchor(step.anchor);
      if (!found) return false;
      attachElement(found);
      return true;
    };

    if (tryAttachPrimary()) {
      const raf = window.requestAnimationFrame(() => {
        if (!cancelled) syncMeasurements(true);
      });
      return () => {
        cancelled = true;
        window.cancelAnimationFrame(raf);
      };
    }

    const observer = new MutationObserver(() => {
      if (!cancelled && tryAttachPrimary()) {
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const timeout = window.setTimeout(() => {
      observer.disconnect();
      if (!cancelled) {
        if (!tryAttachPrimary() && step.fallbackAnchor) {
          const fallback = findVisibleTourAnchor(step.fallbackAnchor);
          if (fallback) {
            attachElement(fallback);
            return;
          }
        }
        syncMeasurements(true);
      }
    }, 1200);

    return () => {
      cancelled = true;
      observer.disconnect();
      window.clearTimeout(timeout);
    };
  }, [activeTab, step.anchor, step.fallbackAnchor, step.id, syncMeasurements]);

  // Keep cutout synced across resize & scroll
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onScrollOrResize = () => syncMeasurements(true);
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
        if (targetInLowerHalf) {
          return { top: 64, left: horiz, right: horiz, maxHeight: "56dvh" };
        }
        const isBottomNavTarget = step.anchor.startsWith("nav-");
        return {
          bottom: isBottomNavTarget ? 88 : 16,
          left: horiz,
          right: horiz,
          maxHeight: "54dvh",
        };
      }
      return {
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        width: 400,
      };
    }

    const cardWidth = 408;
    const gap = 14;

    // If target is inside left sidebar, place popover to the right of target
    if (targetRect.left + targetRect.width < 280 && viewport.w >= 1024) {
      const left = Math.min(
        viewport.w - cardWidth - 16,
        targetRect.left + targetRect.width + gap
      );
      const top = Math.max(16, Math.min(viewport.h - 360, targetRect.top));
      return { top, left, width: cardWidth };
    }

    // Center horizontally relative to spotlight target, clamped to viewport
    const left = Math.max(
      16,
      Math.min(
        viewport.w - cardWidth - 16,
        targetRect.left + targetRect.width / 2 - cardWidth / 2
      )
    );

    const roomBelow = viewport.h - (targetRect.top + targetRect.height);
    if (roomBelow >= 300) {
      return {
        top: targetRect.top + targetRect.height + gap,
        left,
        width: cardWidth,
      };
    }

    if (targetRect.top >= 320) {
      return {
        bottom: Math.max(16, viewport.h - targetRect.top + gap),
        left,
        width: cardWidth,
      };
    }

    return {
      bottom: 20,
      left,
      width: cardWidth,
    };
  }, [isMobileViewport, step.anchor, targetRect, viewport.h, viewport.w]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[75] pointer-events-none">
      {/* SVG Spotlight Mask (lets user see and interact with the highlighted area) */}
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
        {/* Step counter + capability badge + Skip */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span
              aria-live="polite"
              className="rounded-full border border-line bg-surface-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink tabular-nums shrink-0"
            >
              Paso {safeStepIdx + 1}/{steps.length}
            </span>
            <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary-bright truncate">
              {step.badge}
            </span>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
          >
            <span>Saltar</span>
            <X size={13} aria-hidden="true" />
          </button>
        </div>

        {/* Clickable step progress dots */}
        <div
          className="grid gap-1.5"
          style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
          role="group"
          aria-label="Progreso del tour guiado"
        >
          {steps.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Ir al paso ${idx + 1}: ${s.title}`}
              aria-current={idx === safeStepIdx ? "step" : undefined}
              onClick={() => goToStep(idx)}
              className="flex min-h-5 items-center cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-full rounded-full transition-colors ${
                  idx <= safeStepIdx ? "bg-primary" : "bg-line-strong/60"
                }`}
              />
            </button>
          ))}
        </div>

        {/* Main title + real workspace explanation */}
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

        {/* Power-user tip ("Cómo aprovecharlo") */}
        <div className="rounded-xl border border-line bg-surface px-3 py-2.5 flex items-start gap-2">
          <Lightbulb
            size={14}
            className="text-primary-bright shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-semibold text-ink">
              Cómo aprovecharlo
            </p>
            <p className="text-[11px] text-muted leading-relaxed">
              {step.proTip}
            </p>
          </div>
        </div>

        {/* Interactive Try-It + optional Video */}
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

        {/* Navigation footer */}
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
            <span>{isLastStep ? "Probar mi primer paso" : "Siguiente"}</span>
            <ArrowRight size={13} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
