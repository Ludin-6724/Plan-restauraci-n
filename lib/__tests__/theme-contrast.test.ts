import { describe, expect, it } from "vitest";
import { CALENDAR_CATEGORY_META } from "../../features/calendar/types";
import { blendOver, contrastRatio, getThemeVars, resolveThemeId, THEMES } from "../themes";
import { THEME_BOOT_SCRIPT } from "../theme-boot";

/** Resolves a (possibly translucent) token against the surface it sits on. */
function solid(color: string, over: string): string {
  return color.startsWith("rgba") ? blendOver(color, over) : color;
}

describe.each(THEMES.map((t) => [t.id, t] as const))("theme %s — WCAG contrast", (_id, theme) => {
  const v = getThemeVars(theme);
  const canvas = v["--forest-deep"];
  const surfaces = {
    canvas,
    card: v["--surface-1"],
    raised: v["--surface-raised-solid"],
    soft: v["--surface-soft-solid"],
  };

  it.each(Object.entries(surfaces))("ink is AAA-ish (≥ 7) on %s", (_name, bg) => {
    expect(contrastRatio(v["--text"], bg)).toBeGreaterThanOrEqual(7);
  });

  it.each(Object.entries(surfaces))("muted and subtle text pass AA (≥ 4.5) on %s", (_name, bg) => {
    expect(contrastRatio(v["--text-muted"], bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(v["--text-subtle"], bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("text on the primary accent passes AA", () => {
    expect(contrastRatio(v["--on-primary"], v["--primary"])).toBeGreaterThanOrEqual(4.5);
  });

  it("accent text (primary-bright) passes AA on cards and primary-tinted pills", () => {
    expect(contrastRatio(v["--primary-bright"], surfaces.card)).toBeGreaterThanOrEqual(4.5);
    const softPrimaryBg = solid(v["--acc-14"], surfaces.card);
    expect(contrastRatio(v["--primary-bright"], softPrimaryBg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["success", "warning", "info"] as const)("%s text passes AA on its soft badge (card and canvas)", (s) => {
    const bgCard = solid(v[`--${s}-soft`], surfaces.card);
    const bgCanvas = solid(v[`--${s}-soft`], surfaces.canvas);
    expect(contrastRatio(v[`--${s}`], bgCard)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(v[`--${s}`], bgCanvas)).toBeGreaterThanOrEqual(4.5);
  });

  it("danger text passes AA on its soft badge", () => {
    const bg = solid(v["--danger-soft"], surfaces.card);
    expect(contrastRatio(v["--danger-text"], bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["success", "warning", "danger", "info"] as const)("white passes AA on solid %s", (s) => {
    expect(contrastRatio(v["--on-solid"], v[`--${s}-solid`])).toBeGreaterThanOrEqual(4.5);
  });

  it("spiritual accent passes AA on cards", () => {
    expect(contrastRatio(v["--spiritual"], surfaces.card)).toBeGreaterThanOrEqual(4.5);
  });

  it("input-border passes WCAG SC 1.4.11 non-text contrast (≥ 3) on card and raised surfaces", () => {
    const borderOnCard = solid(v["--input-border"], surfaces.card);
    const borderOnRaised = solid(v["--input-border"], surfaces.raised);
    expect(contrastRatio(borderOnCard, surfaces.card)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(borderOnRaised, surfaces.raised)).toBeGreaterThanOrEqual(3);
  });

  it("brand-accent passes AA (≥ 4.5) on canvas, raised, and its soft tint", () => {
    expect(contrastRatio(v["--brand-accent"], surfaces.canvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(v["--brand-accent"], surfaces.raised)).toBeGreaterThanOrEqual(4.5);
    const softBrand = solid(v["--brand-accent-soft"], surfaces.raised);
    expect(contrastRatio(v["--brand-accent"], softBrand)).toBeGreaterThanOrEqual(4.5);
  });

  it("reader ink is comfortable (≥ 7) on the reader page, also under highlights", () => {
    const page = v["--reader-bg"];
    expect(contrastRatio(v["--reader-ink"], page)).toBeGreaterThanOrEqual(7);
    for (const hl of ["--hl-yellow", "--hl-green", "--hl-blue", "--hl-pink"]) {
      expect(contrastRatio(v["--reader-ink"], blendOver(v[hl], page))).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("auto theme", () => {
  it("resolves to Papel by day and Grafito by night", () => {
    expect(resolveThemeId("auto", false)).toBe("blanco");
    expect(resolveThemeId("auto", true)).toBe("grafito");
  });

  it("falls back to grafito for unknown ids", () => {
    expect(resolveThemeId("nope" as never, false)).toBe("grafito");
    expect(resolveThemeId(undefined, true)).toBe("grafito");
  });
});

describe("THEME_BOOT_SCRIPT payload budget & monochrome Notion lock", () => {
  it("stays under 1.5 KB and defaults finance surfaces to monochrome Papel / Grafito", () => {
    expect(THEME_BOOT_SCRIPT.length).toBeLessThan(1500);
    expect(THEME_BOOT_SCRIPT).toContain('"blanco"');
    expect(THEME_BOOT_SCRIPT).toContain('"grafito"');
    const papelVars = getThemeVars(THEMES.find((t) => t.id === "blanco")!);
    expect(papelVars["--primary"]).toBe("#191919");
    expect(papelVars["--brand-accent"]).toBe("#0f766e");
    expect(papelVars["--nav-bg"]).toBe("#ffffff");
    const grafitoVars = getThemeVars(THEMES.find((t) => t.id === "grafito")!);
    expect(grafitoVars["--brand-accent"]).toBe("#2dd4bf");
    expect(grafitoVars["--nav-bg"]).toBe("#141414");
  });
});

describe("Monochrome Notion semantic accents (Calendar palette + R1 red)", () => {
  const monoThemes = THEMES.filter((t) => t.monochrome);
  const calendarColors = Object.values(CALENDAR_CATEGORY_META)
    .map((c) => c.dotColor.toLowerCase())
    .sort();

  it.each(monoThemes.map((t) => [t.id, t] as const))(
    "%s keeps monochrome chrome, separates gain/loss (≥ 3:1), and reuses the 6 Calendar colors",
    (_id, theme) => {
      const v = getThemeVars(theme);
      const isLight = (theme.mode ?? "dark") === "light";

      // Monochrome shell remains intact
      expect(v["--chart-series-1"]).toBe(isLight ? "#191919" : "#ffffff");
      expect(v["--spiritual"]).toBe(isLight ? "#3b3a36" : "#d4d4d0");

      // Distinct semantic gain vs. loss tokens
      expect(v["--success"]).not.toBe(v["--danger-text"]);
      expect(v["--chart-gain"]).not.toBe(v["--chart-loss"]);

      // Non-text chart contrast WCAG SC 1.4.11 (≥ 3:1) on card and canvas
      for (const surface of [v["--surface-1"], v["--forest-deep"]]) {
        expect(contrastRatio(v["--chart-gain"], surface)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(v["--chart-loss"], surface)).toBeGreaterThanOrEqual(3);
      }

      // Donut categories match the exact 6 Calendar dot colors
      const chartCats = [1, 2, 3, 4, 5, 6].map((n) => v[`--chart-cat-${n}`].toLowerCase()).sort();
      expect(chartCats).toEqual(calendarColors);

      // Warning accent exists and Papel warning uses warm AAA amber-brown (≥ 7:1) over yellow highlight, while success passes AA (≥ 4.5:1) on surface-soft
      expect(v["--warning-accent"]).toMatch(/^#/);
      expect(contrastRatio(v["--success"], v["--surface-soft-solid"])).toBeGreaterThanOrEqual(4.5);
      if (isLight) {
        expect(v["--warning"]).toBe("#78350f");
        expect(contrastRatio(v["--warning"], solid(v["--warning-soft"], v["--surface-1"]))).toBeGreaterThanOrEqual(7);
      }
    }
  );
});
