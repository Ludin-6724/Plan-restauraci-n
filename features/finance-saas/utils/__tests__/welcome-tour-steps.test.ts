import { describe, expect, it } from "vitest";
import { COLIBRI_FEATURE_SHOWCASE } from "../feature-showcase";
import {
  MOBILE_SAFE_TOUR_ANCHORS,
  buildTourSteps,
  buildTourStepsForViewport,
  resolveInitialGuidedStepForGoal,
  shouldAutoStartTour,
} from "../welcome-tour-steps";

describe("welcome-tour-steps", () => {
  it("keeps desktop tour within 6 steps including Calendar and prioritizes steps according to user goal", () => {
    const validVideos = new Set(COLIBRI_FEATURE_SHOWCASE.map((i) => i.id));

    for (const goal of ["spending", "debt", "grow", "explore"] as const) {
      const steps = buildTourSteps(goal);
      expect(steps).toHaveLength(6);
      expect(steps[0]?.anchor).toBe("colibri-trigger");
      expect(steps.some((s) => s.anchor === "nav-calendario")).toBe(true);
      expect(new Set(steps.map((s) => s.anchor)).size).toBe(6);
      for (const step of steps) {
        if (step.videoId) {
          expect(validVideos.has(step.videoId)).toBe(true);
        }
      }
    }

    const debtSteps = buildTourSteps("debt");
    expect(debtSteps[2]?.anchor).toBe("nav-deudas");
    expect(debtSteps[3]?.anchor).toBe("nav-estrategia");
    expect(resolveInitialGuidedStepForGoal("debt")).toBe("card");

    const growSteps = buildTourSteps("grow");
    expect(growSteps[3]?.anchor).toBe("nav-inversiones");
    expect(resolveInitialGuidedStepForGoal("grow")).toBe("liquid");
  });

  it("returns 5 strictly mobile-safe steps for iPhone/mobile viewports with zero hidden desktop anchors", () => {
    const allowedMobileAnchors = new Set(MOBILE_SAFE_TOUR_ANCHORS);

    for (const goal of ["spending", "debt", "grow", "explore"] as const) {
      const mobileSteps = buildTourStepsForViewport(goal, true);
      expect(mobileSteps).toHaveLength(5);
      expect(mobileSteps[0]?.anchor).toBe("colibri-trigger");
      expect(mobileSteps.some((s) => s.anchor === "nav-suscripciones")).toBe(true);
      for (const step of mobileSteps) {
        expect(allowedMobileAnchors.has(step.anchor)).toBe(true);
      }
    }

    const debtMobile = buildTourStepsForViewport("debt", true);
    expect(debtMobile[1]?.anchor).toBe("nav-patrimonio");
    expect(debtMobile[2]?.anchor).toBe("nav-suscripciones");
    expect(debtMobile[3]?.anchor).toBe("nav-menu");
  });

  it("auto-starts strictly for new users with empty workspaces and incomplete tour version", () => {
    expect(
      shouldAutoStartTour({
        userId: "u-new",
        serverCompletedVersion: null,
        localCompleted: false,
        isEmptyWorkspace: true,
      })
    ).toBe(true);

    // Existing user with data: never auto-start
    expect(
      shouldAutoStartTour({
        userId: "u-existing",
        serverCompletedVersion: null,
        localCompleted: false,
        isEmptyWorkspace: false,
      })
    ).toBe(false);

    // Already completed on another device (server version matches)
    expect(
      shouldAutoStartTour({
        userId: "u-new",
        serverCompletedVersion: 1,
        localCompleted: false,
        isEmptyWorkspace: true,
      })
    ).toBe(false);

    // Future version bump triggers re-onboarding on empty workspace
    expect(
      shouldAutoStartTour({
        userId: "u-new",
        serverCompletedVersion: 1,
        localCompleted: false,
        isEmptyWorkspace: true,
        targetVersion: 2,
      })
    ).toBe(true);
  });
});
