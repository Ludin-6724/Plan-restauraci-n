/** Pure geometry and clamping helpers for the resizable Reading/Notes split workspace. */

export const DEFAULT_SPLIT_RATIO = 0.56;
export const MIN_SPLIT_RATIO = 0.28;
export const MAX_SPLIT_RATIO = 0.72;
export const MIN_PANE_PX = 280;
export const DIVIDER_WIDTH_PX = 24;
export const SNAP_CENTER_RATIO = 0.5;
export const SNAP_THRESHOLD = 0.015;

export type SplitBounds = {
  min: number;
  max: number;
};

/**
 * Computes safe [min, max] ratios intersecting percentage limits with minimum pixel pane widths.
 * Guarantees min <= max even on unusually narrow desktop viewports.
 */
export function getSplitBounds(containerWidthPx?: number): SplitBounds {
  if (
    typeof containerWidthPx !== "number" ||
    !Number.isFinite(containerWidthPx) ||
    containerWidthPx <= DIVIDER_WIDTH_PX
  ) {
    return { min: MIN_SPLIT_RATIO, max: MAX_SPLIT_RATIO };
  }

  const panesWidth = containerWidthPx - DIVIDER_WIDTH_PX;
  const pxMinRatio = MIN_PANE_PX / panesWidth;

  if (pxMinRatio >= 0.5) {
    return { min: 0.5, max: 0.5 };
  }

  const min = Math.max(MIN_SPLIT_RATIO, pxMinRatio);
  const max = Math.min(MAX_SPLIT_RATIO, 1 - pxMinRatio);
  if (min > max) {
    return { min: 0.5, max: 0.5 };
  }

  return { min, max };
}

/** Clamps a ratio to safe split bounds and rounds to 4 decimal places. */
export function clampSplitRatio(ratio: number, containerWidthPx?: number): number {
  if (!Number.isFinite(ratio)) return DEFAULT_SPLIT_RATIO;
  const { min, max } = getSplitBounds(containerWidthPx);
  const clamped = Math.min(max, Math.max(min, ratio));
  return Math.round(clamped * 10000) / 10000;
}

/**
 * Maps a horizontal pointer coordinate inside a split container to a clamped split ratio.
 * Keeps the divider handle centered directly under the pointer and optionally snaps softly to 50/50.
 */
export function ratioFromPointer(
  clientX: number,
  rectLeft: number,
  rectWidth: number,
  opts: { snap?: boolean } = {}
): number {
  const panesWidth = rectWidth - DIVIDER_WIDTH_PX;
  if (!Number.isFinite(clientX) || !Number.isFinite(rectLeft) || panesWidth <= 0) {
    return DEFAULT_SPLIT_RATIO;
  }

  const raw = (clientX - rectLeft - DIVIDER_WIDTH_PX / 2) / panesWidth;
  const { snap = true } = opts;
  const snapped =
    snap && Math.abs(raw - SNAP_CENTER_RATIO) <= SNAP_THRESHOLD ? SNAP_CENTER_RATIO : raw;

  return clampSplitRatio(snapped, rectWidth);
}

/** Adjusts the split ratio by a signed delta (used by keyboard arrow navigation). */
export function stepSplitRatio(current: number, delta: number, containerWidthPx?: number): number {
  const base = Number.isFinite(current) ? current : DEFAULT_SPLIT_RATIO;
  return clampSplitRatio(base + delta, containerWidthPx);
}

/** Parses a persisted localStorage split ratio safely, falling back to DEFAULT_SPLIT_RATIO. */
export function parseSplitRatio(raw: string | null): number {
  if (!raw) return DEFAULT_SPLIT_RATIO;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return DEFAULT_SPLIT_RATIO;
  return clampSplitRatio(parsed);
}

/** Formats left/right integer percentages that always sum to 100%. */
export function formatSplitPercentages(ratio: number): { left: number; right: number } {
  const left = Math.round(clampSplitRatio(ratio) * 100);
  return { left, right: 100 - left };
}
