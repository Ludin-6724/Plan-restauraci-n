import { describe, expect, it } from "vitest";
import { COLIBRI_GUIDE_TOPICS } from "../colibri-guided-tour";
import {
  COLIBRI_FEATURE_SHOWCASE,
  COLIBRI_HERO_REEL,
  getFeatureShowcaseById,
} from "../feature-showcase";

describe("feature-showcase", () => {
  it("defines 6 unique concrete showcase items with valid video, poster, and Spanish captions paths", () => {
    expect(COLIBRI_FEATURE_SHOWCASE).toHaveLength(6);

    const ids = new Set(COLIBRI_FEATURE_SHOWCASE.map((item) => item.id));
    expect(ids.size).toBe(6);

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

  it("covers photo receipt capture, voice recurring, debt payments, investments, reports, and AI plan", () => {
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
  });
});
