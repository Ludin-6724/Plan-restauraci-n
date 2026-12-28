import { describe, expect, it } from "vitest";
import {
  easeOutExpo,
  formatGtqLanding,
  interpolateAmount,
} from "../count-up";

describe("count-up math", () => {
  it("clamps easeOutExpo cleanly to [0, 1] with monotonic deceleration", () => {
    expect(easeOutExpo(-0.5)).toBe(0);
    expect(easeOutExpo(0)).toBe(0);
    expect(easeOutExpo(1)).toBe(1);
    expect(easeOutExpo(1.5)).toBe(1);

    const midEarly = easeOutExpo(0.25);
    const midLate = easeOutExpo(0.75);
    expect(midEarly).toBeGreaterThan(0.5); // fast initial acceleration
    expect(midLate).toBeGreaterThan(midEarly);
  });

  it("interpolates and formats GTQ amounts accurately to 2 decimals", () => {
    expect(interpolateAmount(0, 3550, 0)).toBe(0);
    expect(interpolateAmount(0, 3550, 1)).toBe(3550);
    expect(formatGtqLanding(3550)).toBe("Q3,550.00");
    expect(formatGtqLanding(-185.5)).toBe("\u2212Q185.50");
  });
});
