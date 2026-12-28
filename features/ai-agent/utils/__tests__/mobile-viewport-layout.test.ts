import { describe, expect, it } from "vitest";
import { computeMobileKeyboardViewport } from "../mobile-viewport-layout";

describe("computeMobileKeyboardViewport", () => {
  it("detects open keyboard on iOS Safari where innerHeight stays static and visualViewport shrinks", () => {
    const result = computeMobileKeyboardViewport({
      baselineHeight: 844,
      layoutHeight: 844,
      viewportHeight: 490,
      viewportOffsetTop: 42,
      viewportWidth: 390,
    });

    expect(result).toEqual({
      isMobile: true,
      keyboardOpen: true,
      heightPx: 490,
      topPx: 42,
    });
  });

  it("detects open keyboard on Android Chrome where innerHeight shrinks alongside visualViewport", () => {
    const result = computeMobileKeyboardViewport({
      baselineHeight: 800,
      layoutHeight: 460,
      viewportHeight: 460,
      viewportOffsetTop: 0,
      viewportWidth: 360,
    });

    expect(result).toEqual({
      isMobile: true,
      keyboardOpen: true,
      heightPx: 460,
      topPx: 0,
    });
  });

  it("ignores minor mobile URL bar chrome resizes below threshold", () => {
    const result = computeMobileKeyboardViewport({
      baselineHeight: 844,
      layoutHeight: 844,
      viewportHeight: 790,
      viewportOffsetTop: 0,
      viewportWidth: 390,
    });

    expect(result).toEqual({
      isMobile: true,
      keyboardOpen: false,
      heightPx: 790,
      topPx: 0,
    });
  });

  it("treats desktop viewports (>= 640px) as non-mobile", () => {
    const result = computeMobileKeyboardViewport({
      baselineHeight: 900,
      layoutHeight: 900,
      viewportHeight: 500,
      viewportOffsetTop: 0,
      viewportWidth: 1280,
    });

    expect(result).toEqual({
      isMobile: false,
      keyboardOpen: false,
      heightPx: 500,
      topPx: 0,
    });
  });

  it("clamps negative iOS overscroll offsetTop to 0 and protects minimum height", () => {
    const result = computeMobileKeyboardViewport({
      baselineHeight: 844,
      layoutHeight: 844,
      viewportHeight: 90,
      viewportOffsetTop: -24,
      viewportWidth: 375,
    });

    expect(result).toEqual({
      isMobile: true,
      keyboardOpen: true,
      heightPx: 160,
      topPx: 0,
    });
  });
});
