"use client";

import {
  useCallback,
  useEffect,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { GripVertical } from "lucide-react";
import {
  DEFAULT_SPLIT_RATIO,
  MAX_SPLIT_RATIO,
  MIN_SPLIT_RATIO,
  clampSplitRatio,
  formatSplitPercentages,
  ratioFromPointer,
  stepSplitRatio,
} from "../utils/split-layout";

type Props = {
  /** Persisted ratio of the reading pane width (0.28..0.72). */
  ratio: number;
  /** Called once when drag ends, on keyboard adjustment, or on double-click reset. */
  onRatioChange: (nextRatio: number) => void;
  /** When false on desktop, collapses into a single centered reading column. */
  showRight: boolean;
  left: ReactNode;
  right: ReactNode;
};

const KEYBOARD_STEP = 0.03;
const KEYBOARD_LARGE_STEP = 0.08;

/**
 * Resizable desktop split pane between Scripture reading and Study Notes.
 * Updates CSS custom property `--study-split` directly via DOM ref during pointer drag
 * so neither the Bible verses nor Tiptap editor re-render until drag completes.
 */
export function StudySplitPane({ ratio, onRatioChange, showRight, left, right }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const badgeRef = useRef<HTMLSpanElement | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dragRef = useRef<{
    pointerId: number | null;
    rectLeft: number;
    rectWidth: number;
    latestRatio: number;
  }>({
    pointerId: null,
    rectLeft: 0,
    rectWidth: 0,
    latestRatio: ratio,
  });

  const applyVisualRatio = useCallback((nextRatio: number) => {
    const container = containerRef.current;
    if (container) {
      container.style.setProperty("--study-split", String(nextRatio));
    }
    const badge = badgeRef.current;
    if (badge) {
      const { left: l, right: r } = formatSplitPercentages(nextRatio);
      badge.textContent = `${l}% · ${r}%`;
    }
    const rail = railRef.current;
    if (rail) {
      rail.setAttribute("aria-valuenow", String(Math.round(nextRatio * 100)));
    }
  }, []);

  /* Keep CSS variable in sync when external ratio changes (e.g. storage sync or reset). */
  useEffect(() => {
    if (dragRef.current.pointerId !== null) return;
    dragRef.current.latestRatio = ratio;
    applyVisualRatio(ratio);
  }, [ratio, applyVisualRatio]);

  /* Always release global drag cursor lock and timers on unmount. */
  useEffect(() => {
    return () => {
      document.documentElement.classList.remove("study-resizing");
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  const triggerSmoothTransition = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    container.dataset.resetting = "true";
    resetTimerRef.current = setTimeout(() => {
      if (containerRef.current) delete containerRef.current.dataset.resetting;
      resetTimerRef.current = null;
    }, 200);
  }, []);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const container = containerRef.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) return;

    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    delete container.dataset.resetting;

    dragRef.current = {
      pointerId: e.pointerId,
      rectLeft: rect.left,
      rectWidth: rect.width,
      latestRatio: clampSplitRatio(ratio, rect.width),
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* Ignore synthetic pointer events where capture is unavailable */
    }

    e.currentTarget.dataset.dragging = "true";
    document.documentElement.classList.add("study-resizing");
    applyVisualRatio(dragRef.current.latestRatio);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.pointerId !== e.pointerId) return;

    const next = ratioFromPointer(e.clientX, drag.rectLeft, drag.rectWidth, {
      snap: !e.shiftKey,
    });
    if (next === drag.latestRatio) return;

    drag.latestRatio = next;
    applyVisualRatio(next);
  };

  const finishDrag = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.pointerId !== e.pointerId) return;

    drag.pointerId = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    delete e.currentTarget.dataset.dragging;
    document.documentElement.classList.remove("study-resizing");

    if (drag.latestRatio !== ratio) {
      onRatioChange(drag.latestRatio);
    }
  };

  const handleDoubleClick = () => {
    const width = containerRef.current?.getBoundingClientRect().width;
    const next = clampSplitRatio(DEFAULT_SPLIT_RATIO, width);
    triggerSmoothTransition();
    applyVisualRatio(next);
    onRatioChange(next);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const width = containerRef.current?.getBoundingClientRect().width;
    const step = e.shiftKey ? KEYBOARD_LARGE_STEP : KEYBOARD_STEP;
    let next: number | null = null;

    if (e.key === "ArrowLeft") next = stepSplitRatio(ratio, -step, width);
    else if (e.key === "ArrowRight") next = stepSplitRatio(ratio, step, width);
    else if (e.key === "Home") next = clampSplitRatio(MIN_SPLIT_RATIO, width);
    else if (e.key === "End") next = clampSplitRatio(MAX_SPLIT_RATIO, width);
    else if (e.key === "Enter" || e.key === "0") next = clampSplitRatio(DEFAULT_SPLIT_RATIO, width);

    if (next === null) return;
    e.preventDefault();
    triggerSmoothTransition();
    applyVisualRatio(next);
    onRatioChange(next);
  };

  if (!showRight) {
    return <div className="max-w-3xl mx-auto">{left}</div>;
  }

  const initialPct = formatSplitPercentages(ratio);

  return (
    <div
      ref={containerRef}
      className="study-split-grid"
      style={{ "--study-split": String(ratio) } as CSSProperties}
    >
      <div className="min-w-0">{left}</div>

      {/* Desktop interactive center divider rail with viewport-sticky grip pill */}
      <div
        ref={railRef}
        role="separator"
        aria-orientation="vertical"
        aria-label="Ajustar tamaño entre lectura y notas"
        aria-valuemin={Math.round(MIN_SPLIT_RATIO * 100)}
        aria-valuemax={Math.round(MAX_SPLIT_RATIO * 100)}
        aria-valuenow={initialPct.left}
        tabIndex={0}
        title="Arrastra para ajustar el ancho · Doble clic para restablecer"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onDoubleClick={handleDoubleClick}
        onKeyDown={handleKeyDown}
        className="group hidden lg:flex relative self-stretch items-start justify-center w-6 cursor-col-resize select-none touch-none focus:outline-none"
      >
        {/* Full-height subtle hairline track */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-3 left-1/2 -translate-x-1/2 w-px rounded-full bg-line/70 transition-all duration-150 group-hover:w-0.5 group-hover:bg-primary/65 group-focus-visible:w-0.5 group-focus-visible:bg-primary group-data-[dragging=true]:w-0.5 group-data-[dragging=true]:bg-primary"
        />

        {/* Viewport-sticky center pill handle (offset so it also rests visually centered at scrollY=0) */}
        <div className="sticky top-[46vh] mt-[min(26vh,13rem)] mb-12 z-10 pointer-events-none flex items-center justify-center py-2">
          <span
            ref={badgeRef}
            aria-hidden="true"
            className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-line bg-surface-raised px-2 py-0.5 text-[10px] font-semibold tabular-nums text-ink shadow-md opacity-0 transition-opacity duration-100 group-data-[dragging=true]:opacity-100"
          >
            {initialPct.left}% · {initialPct.right}%
          </span>

          <span
            aria-hidden="true"
            className="flex h-12 w-3.5 items-center justify-center rounded-full border border-line bg-surface-raised text-subtle shadow-sm transition-all duration-150 group-hover:h-14 group-hover:w-4 group-hover:border-primary group-hover:text-primary-bright group-focus-visible:h-14 group-focus-visible:w-4 group-focus-visible:border-primary group-focus-visible:text-primary-bright group-focus-visible:ring-2 group-focus-visible:ring-primary group-data-[dragging=true]:h-14 group-data-[dragging=true]:w-4 group-data-[dragging=true]:border-primary group-data-[dragging=true]:bg-primary group-data-[dragging=true]:text-on-primary"
          >
            <GripVertical size={12} aria-hidden="true" className="shrink-0" />
          </span>
        </div>
      </div>

      <div className="hidden lg:block min-w-0">{right}</div>
    </div>
  );
}
