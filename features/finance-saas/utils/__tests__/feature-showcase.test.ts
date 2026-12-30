import { describe, expect, it } from "vitest";
import { COLIBRI_GUIDE_TOPICS } from "../colibri-guided-tour";
import {
  COLIBRI_FEATURE_SHOWCASE,
  COLIBRI_HERO_REEL,
  SHOWCASE_GROUP_META,
  getFeatureShowcaseById,
  getWelcomeDemoIdsForGoal,
} from "../feature-showcase";

describe("feature-showcase", () => {
  it("defines 13 unique concrete showcase items (including new Cuentas, Chat 0 cuota, and Pagos fijos hubs) with valid video, poster, captions, and ordered chapters", () => {
    expect(COLIBRI_FEATURE_SHOWCASE).toHaveLength(13);

    const ids = new Set(COLIBRI_FEATURE_SHOWCASE.map((item) => item.id));
    expect(ids.size).toBe(13);

    const validTopics = new Set(COLIBRI_GUIDE_TOPICS.map((t) => t.id));
    const validGroups = new Set(
      SHOWCASE_GROUP_META.filter((g) => g.id !== "all").map((g) => g.id)
    );

    for (const item of COLIBRI_FEATURE_SHOWCASE) {
      expect(item.video.src).toMatch(/^\/videos\/features\/[a-z0-9-]+\.mp4$/);
      expect(item.video.poster).toMatch(/^\/videos\/features\/[a-z0-9-]+\.jpg$/);
      expect(item.video.captions).toMatch(/^\/videos\/features\/[a-z0-9-]+\.vtt$/);
      expect(item.video.durationSec).toBeGreaterThanOrEqual(7);
      expect(validTopics.has(item.guideTopic)).toBe(true);
      expect(validGroups.has(item.showcaseGroup)).toBe(true);
      expect(getFeatureShowcaseById(item.id).title).toBe(item.title);

      expect(item.chapters).toHaveLength(3);
      expect(item.chapters[0].timeSec).toBe(0);
      expect(item.chapters[1].timeSec).toBeGreaterThan(item.chapters[0].timeSec);
      expect(item.chapters[2].timeSec).toBeGreaterThan(item.chapters[1].timeSec);
      expect(item.chapters[2].timeSec).toBeLessThan(item.video.durationSec);
    }

    expect(COLIBRI_HERO_REEL.video.src).toBe("/videos/features/hero-reel.mp4");
    expect(COLIBRI_HERO_REEL.chapters).toHaveLength(4);
  });

  it("covers photo OCR, WhatsApp voice, 0-quota chat & memory, accounts sliders/colors, status-grouped payables, debts, receivables, weekly close, investments, reports, AI plan, and Calendar gift", () => {
    const modes = new Set(COLIBRI_FEATURE_SHOWCASE.map((i) => i.mode));
    expect(modes.has("photo")).toBe(true);
    expect(modes.has("voice")).toBe(true);
    expect(modes.has("tap")).toBe(true);

    expect(getFeatureShowcaseById("receipt-photo").mode).toBe("photo");
    expect(getFeatureShowcaseById("voice-recurring").mode).toBe("voice");
    expect(getFeatureShowcaseById("colibri-smart-chat").isNew).toBe(true);
    expect(getFeatureShowcaseById("accounts-hub").isNew).toBe(true);
    expect(getFeatureShowcaseById("accounts-hub").tryAction.tab).toBe("tarjetas");
    expect(getFeatureShowcaseById("payables-hub").isNew).toBe(true);
    expect(getFeatureShowcaseById("payables-hub").tryAction.tab).toBe("suscripciones");
    expect(getFeatureShowcaseById("debt-payment").tourAnchor).toBe("debts-hub");
    expect(getFeatureShowcaseById("investments").tourAnchor).toBe("investments-hub");
    expect(getFeatureShowcaseById("reports").tourAnchor).toBe("liquidity-card");
    expect(getFeatureShowcaseById("plan-ia").tourAnchor).toBe("strategy-hub");
    expect(getFeatureShowcaseById("card-scanner").mode).toBe("photo");
    expect(getFeatureShowcaseById("receivables").tryAction.tab).toBe("cobrar");
    expect(getFeatureShowcaseById("weekly-close").tryAction.shellAction).toBe(
      "open-weekly-close"
    );
    expect(getFeatureShowcaseById("calendar-gift").tourAnchor).toBe("calendar-hub");
    expect(getFeatureShowcaseById("calendar-gift").tryAction.tab).toBe("calendario");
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
      "accounts-hub",
      "investments",
    ]);
    expect(getWelcomeDemoIdsForGoal("explore")).toEqual([
      "receipt-photo",
      "colibri-smart-chat",
    ]);
  });
});
