import { describe, expect, it } from "vitest";
import { COLIBRI_GUIDE_TOPICS } from "../colibri-guided-tour";
import {
  COLIBRI_FEATURE_SHOWCASE,
  COLIBRI_HERO_REEL,
  getFeatureShowcaseById,
  getWelcomeDemoIdsForGoal,
} from "../feature-showcase";

describe("feature-showcase", () => {
  it("defines 10 unique concrete showcase items (including free Calendar) with valid video, poster, and Spanish captions paths", () => {
    expect(COLIBRI_FEATURE_SHOWCASE).toHaveLength(10);

    const ids = new Set(COLIBRI_FEATURE_SHOWCASE.map((item) => item.id));
    expect(ids.size).toBe(10);

    const validTopics = new Set(COLIBRI_GUIDE_TOPICS.map((t) => t.id));

    for (const item of COLIBRI_FEATURE_SHOWCASE) {
      expect(item.video.src).toMatch(/^\/videos\/features\/[a-z0-9-]+\.mp4$/);
      expect(item.video.poster).toMatch(/^\/videos\/features\/[a-z0-9-]+\.jpg$/);
      expect(item.video.captions).toMatch(/^\/videos\/features\/[a-z0-9-]+\.vtt$/);
      expect(item.video.durationSec).toBeGreaterThanOrEqual(5);
      expect(validTopics.has(item.guideTopic)).toBe(true);
      expect(getFeatureShowcaseById(item.id).title).toBe(item.title);
    }

    expect(COLIBRI_HERO_REEL.video.src).toBe("/videos/features/hero-reel.mp4");
  });

  it("covers photo receipt & card OCR, voice recurring, debt payments, receivables, weekly close, investments, reports, AI plan, and Calendar gift", () => {
    const modes = new Set(COLIBRI_FEATURE_SHOWCASE.map((i) => i.mode));
    expect(modes.has("photo")).toBe(true);
    expect(modes.has("voice")).toBe(true);
    expect(modes.has("tap")).toBe(true);

    expect(getFeatureShowcaseById("receipt-photo").mode).toBe("photo");
    expect(getFeatureShowcaseById("voice-recurring").mode).toBe("voice");
    expect(getFeatureShowcaseById("debt-payment").tourAnchor).toBe("nav-deudas");
    expect(getFeatureShowcaseById("investments").tourAnchor).toBe("nav-inversiones");
    expect(getFeatureShowcaseById("reports").tourAnchor).toBe("liquidity-card");
    expect(getFeatureShowcaseById("plan-ia").tourAnchor).toBe("nav-estrategia");
    expect(getFeatureShowcaseById("card-scanner").mode).toBe("photo");
    expect(getFeatureShowcaseById("receivables").tryAction.tab).toBe("cobrar");
    expect(getFeatureShowcaseById("weekly-close").tryAction.shellAction).toBe(
      "open-weekly-close"
    );
    expect(getFeatureShowcaseById("calendar-gift").tourAnchor).toBe(
      "nav-calendario"
    );
    expect(getFeatureShowcaseById("calendar-gift").tryAction.tab).toBe(
      "calendario"
    );
  });

  it("selects 2 distinct personalized welcome demos for each onboarding goal", () => {
    expect(getWelcomeDemoIdsForGoal("spending")).toEqual([
      "receipt-photo",
      "voice-recurring",
    ]);
    expect(getWelcomeDemoIdsForGoal("debt")).toEqual([
      "card-scanner",
      "plan-ia",
    ]);
    expect(getWelcomeDemoIdsForGoal("grow")).toEqual([
      "investments",
      "reports",
    ]);
    expect(getWelcomeDemoIdsForGoal("explore")).toEqual([
      "receipt-photo",
      "card-scanner",
    ]);
  });
});
