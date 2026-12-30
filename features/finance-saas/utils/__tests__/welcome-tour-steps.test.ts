import { describe, expect, it } from "vitest";
import { COLIBRI_FEATURE_SHOWCASE } from "../feature-showcase";
import { CURRENT_WELCOME_TOUR_VERSION } from "../tour-storage";
import {
  MOBILE_SAFE_TOUR_ANCHORS,
  buildTourSteps,
  buildTourStepsForViewport,
  resolveInitialGuidedStepForGoal,
  shouldAutoStartTour,
} from "../welcome-tour-steps";

describe("welcome-tour-steps", () => {
  it("keeps desktop tour focused at 5 real module steps with badges, proTips, and goal prioritization", () => {
    const validVideos = new Set(COLIBRI_FEATURE_SHOWCASE.map((i) => i.id));

    for (const goal of ["spending", "debt", "grow", "explore"] as const) {
      const steps = buildTourSteps(goal);
      expect(steps).toHaveLength(5);
      expect(steps[0]?.anchor).toBe("colibri-trigger");
      expect(steps[1]?.anchor).toBe("liquidity-card");
      expect(steps[1]?.tryIt?.action).toBe("instant-query");
      expect(steps[1]?.tryIt?.prompt).toBeTruthy();
      expect(new Set(steps.map((s) => s.anchor)).size).toBe(5);
      expect(
        steps.some((s) => s.route === "calendario" || s.route === "estrategia")
      ).toBe(true);

      for (const step of steps) {
        expect(step.badge.trim().length).toBeGreaterThan(0);
        expect(step.proTip.trim().length).toBeGreaterThan(10);
        if (step.videoId) {
          expect(validVideos.has(step.videoId)).toBe(true);
        }
      }
    }

    const debtSteps = buildTourSteps("debt");
    expect(debtSteps[2]?.anchor).toBe("debts-hub");
    expect(debtSteps[2]?.route).toBe("deudas");
    expect(debtSteps[3]?.anchor).toBe("payables-hub");
    expect(debtSteps[4]?.anchor).toBe("strategy-hub");
    expect(debtSteps[4]?.route).toBe("estrategia");
    expect(resolveInitialGuidedStepForGoal("debt")).toBe("card");

    const growSteps = buildTourSteps("grow");
    expect(growSteps[2]?.anchor).toBe("accounts-hub");
    expect(growSteps[3]?.anchor).toBe("investments-hub");
    expect(growSteps[3]?.route).toBe("inversiones");
    expect(growSteps[4]?.anchor).toBe("calendar-hub");
    expect(resolveInitialGuidedStepForGoal("grow")).toBe("liquid");
  });

  it("returns 5 mobile-safe real-module steps with visible mobile nav fallbacks", () => {
    const allowedMobileAnchors = new Set(MOBILE_SAFE_TOUR_ANCHORS);

    for (const goal of ["spending", "debt", "grow", "explore"] as const) {
      const mobileSteps = buildTourStepsForViewport(goal, true);
      expect(mobileSteps).toHaveLength(5);
      expect(mobileSteps[0]?.anchor).toBe("colibri-trigger");
      expect(mobileSteps[1]?.anchor).toBe("liquidity-card");

      for (const step of mobileSteps) {
        expect(allowedMobileAnchors.has(step.anchor)).toBe(true);
        if (step.fallbackAnchor) {
          expect(allowedMobileAnchors.has(step.fallbackAnchor)).toBe(true);
        }
      }

      // Steps 3..5 navigate to non-home views and must provide a mobile nav fallback
      for (const step of mobileSteps.slice(2)) {
        expect(step.fallbackAnchor).toBeDefined();
      }
    }

    const debtMobile = buildTourStepsForViewport("debt", true);
    expect(debtMobile[2]?.fallbackAnchor).toBe("nav-patrimonio");
    expect(debtMobile[3]?.fallbackAnchor).toBe("nav-suscripciones");
    expect(debtMobile[4]?.fallbackAnchor).toBe("nav-menu");
  });

  it("auto-starts strictly for new users with empty workspaces and incomplete tour version", () => {
    expect(CURRENT_WELCOME_TOUR_VERSION).toBe(2);

    expect(
      shouldAutoStartTour({
        userId: "u-new",
        serverCompletedVersion: null,
        localCompleted: false,
        isEmptyWorkspace: true,
      })
    ).toBe(true);

    // Existing user with data: never auto-start even after a tour version bump
    expect(
      shouldAutoStartTour({
        userId: "u-existing",
        serverCompletedVersion: 1,
        localCompleted: false,
        isEmptyWorkspace: false,
      })
    ).toBe(false);

    // v1 completed but workspace is still empty -> eligible for v2
    expect(
      shouldAutoStartTour({
        userId: "u-empty-v1",
        serverCompletedVersion: 1,
        localCompleted: false,
        isEmptyWorkspace: true,
      })
    ).toBe(true);

    // Already completed current version on another device
    expect(
      shouldAutoStartTour({
        userId: "u-new",
        serverCompletedVersion: CURRENT_WELCOME_TOUR_VERSION,
        localCompleted: false,
        isEmptyWorkspace: true,
      })
    ).toBe(false);

    // Future version bump triggers re-onboarding on empty workspace
    expect(
      shouldAutoStartTour({
        userId: "u-new",
        serverCompletedVersion: CURRENT_WELCOME_TOUR_VERSION,
        localCompleted: false,
        isEmptyWorkspace: true,
        targetVersion: CURRENT_WELCOME_TOUR_VERSION + 1,
      })
    ).toBe(true);
  });
});
