import { describe, expect, it } from "vitest";
import {
  DEFAULT_SPLIT_RATIO,
  DIVIDER_WIDTH_PX,
  MAX_SPLIT_RATIO,
  MIN_SPLIT_RATIO,
  SNAP_CENTER_RATIO,
  clampSplitRatio,
  formatSplitPercentages,
  getSplitBounds,
  parseSplitRatio,
  ratioFromPointer,
  stepSplitRatio,
} from "../split-layout";

describe("getSplitBounds", () => {
  it("uses percentage defaults when no container width is supplied", () => {
    expect(getSplitBounds()).toEqual({ min: MIN_SPLIT_RATIO, max: MAX_SPLIT_RATIO });
  });

  it("preserves full percentage range on wide screens", () => {
    expect(getSplitBounds(1400)).toEqual({ min: MIN_SPLIT_RATIO, max: MAX_SPLIT_RATIO });
  });

  it("tightens bounds symmetrically on narrower desktop viewports to protect minimum pane widths", () => {
    const bounds = getSplitBounds(736); // ~1024px viewport with open sidebar
    expect(bounds.min).toBeGreaterThan(MIN_SPLIT_RATIO);
    expect(bounds.max).toBeLessThan(MAX_SPLIT_RATIO);
    expect(bounds.min + bounds.max).toBeCloseTo(1, 5);
  });

  it("locks cleanly to 0.5 when container is too narrow for two minimum panes", () => {
    expect(getSplitBounds(500)).toEqual({ min: 0.5, max: 0.5 });
  });
});

describe("clampSplitRatio", () => {
  it("clamps below min and above max", () => {
    expect(clampSplitRatio(0.05)).toBe(MIN_SPLIT_RATIO);
    expect(clampSplitRatio(0.95)).toBe(MAX_SPLIT_RATIO);
  });

  it("falls back to default for non-finite inputs", () => {
    expect(clampSplitRatio(Number.NaN)).toBe(DEFAULT_SPLIT_RATIO);
    expect(clampSplitRatio(Number.POSITIVE_INFINITY)).toBe(DEFAULT_SPLIT_RATIO);
  });
});

describe("ratioFromPointer", () => {
  const rectLeft = 100;
  const rectWidth = 1024; // panesWidth = 1000

  it("maps exact center pointer to 0.50 without cursor drift", () => {
    const centerX = rectLeft + rectWidth / 2;
    expect(ratioFromPointer(centerX, rectLeft, rectWidth)).toBe(0.5);
  });

  it("applies subtle magnetic snap near 50% when snap is enabled", () => {
    const slightlyOffCenter = rectLeft + DIVIDER_WIDTH_PX / 2 + 510; // raw = 0.51
    expect(ratioFromPointer(slightlyOffCenter, rectLeft, rectWidth, { snap: true })).toBe(
      SNAP_CENTER_RATIO
    );
  });

  it("bypasses magnetic snap when snap is false (e.g. holding Shift)", () => {
    const slightlyOffCenter = rectLeft + DIVIDER_WIDTH_PX / 2 + 510; // raw = 0.51
    expect(ratioFromPointer(slightlyOffCenter, rectLeft, rectWidth, { snap: false })).toBe(0.51);
  });

  it("clamps pointers dragged outside the container", () => {
    expect(ratioFromPointer(rectLeft - 200, rectLeft, rectWidth)).toBe(MIN_SPLIT_RATIO);
    expect(ratioFromPointer(rectLeft + rectWidth + 200, rectLeft, rectWidth)).toBe(MAX_SPLIT_RATIO);
  });
});

describe("stepSplitRatio", () => {
  it("steps smoothly by positive and negative deltas and respects bounds", () => {
    expect(stepSplitRatio(0.5, 0.03)).toBe(0.53);
    expect(stepSplitRatio(0.5, -0.03)).toBe(0.47);
    expect(stepSplitRatio(0.7, 0.1)).toBe(MAX_SPLIT_RATIO);
    expect(stepSplitRatio(0.3, -0.1)).toBe(MIN_SPLIT_RATIO);
  });
});

describe("parseSplitRatio", () => {
  it("returns default for empty or invalid values", () => {
    expect(parseSplitRatio(null)).toBe(DEFAULT_SPLIT_RATIO);
    expect(parseSplitRatio("")).toBe(DEFAULT_SPLIT_RATIO);
    expect(parseSplitRatio("not-a-number")).toBe(DEFAULT_SPLIT_RATIO);
  });

  it("clamps valid out-of-range stored values", () => {
    expect(parseSplitRatio("0.1")).toBe(MIN_SPLIT_RATIO);
    expect(parseSplitRatio("0.9")).toBe(MAX_SPLIT_RATIO);
    expect(parseSplitRatio("0.62")).toBe(0.62);
  });
});

describe("formatSplitPercentages", () => {
  it("returns integer percentages that sum to 100", () => {
    expect(formatSplitPercentages(0.56)).toEqual({ left: 56, right: 44 });
    expect(formatSplitPercentages(0.5)).toEqual({ left: 50, right: 50 });
  });
});
