// Regenerates the :root defaults + Tailwind @theme block at the top of app/globals.css
// from lib/themes.ts, so CSS fallbacks never drift from the JS token engine.
// Usage: node scripts/generate-theme-css.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { getTheme, getThemeVars } from "../lib/themes.ts";

const CSS_PATH = new URL("../app/globals.css", import.meta.url);
const START = "/* @generated theme-tokens:start */";
const END = "/* @generated theme-tokens:end */";

const vars = getThemeVars(getTheme("grafito"));
const papelVars = getThemeVars(getTheme("blanco"));

/** Tailwind color utilities → CSS variable (only semantic roles, never raw palette). */
const COLORS = {
  background: "--forest-deep",
  foreground: "--text",
  canvas: "--forest-deep",
  surface: "--forest-mid",
  "surface-1": "--surface-1",
  "surface-raised": "--surface-raised-solid",
  "surface-soft": "--surface-soft-solid",
  sunken: "--surface-sunken",
  hover: "--surface-hover",
  scrim: "--overlay-scrim",
  ink: "--text",
  muted: "--text-muted",
  subtle: "--text-subtle",
  line: "--line",
  "line-strong": "--line-strong",
  "input-border": "--input-border",
  primary: "--primary",
  "primary-bright": "--primary-bright",
  "on-primary": "--on-primary",
  "on-primary-soft": "--on-primary-soft",
  "brand-accent": "--brand-accent",
  "brand-accent-soft": "--brand-accent-soft",
  "brand-accent-line": "--brand-accent-line",
  spiritual: "--spiritual",
  "spiritual-soft": "--spiritual-soft",
  "spiritual-line": "--spiritual-line",
  success: "--success",
  "success-soft": "--success-soft",
  "success-line": "--success-line",
  "success-solid": "--success-solid",
  warning: "--warning",
  "warning-accent": "--warning-accent",
  "warning-soft": "--warning-soft",
  "warning-line": "--warning-line",
  "warning-solid": "--warning-solid",
  danger: "--danger",
  "danger-text": "--danger-text",
  "danger-deep": "--danger-deep",
  "danger-soft": "--danger-soft",
  "danger-line": "--danger-line",
  "danger-solid": "--danger-solid",
  info: "--info",
  "info-soft": "--info-soft",
  "info-line": "--info-line",
  "info-solid": "--info-solid",
  "on-solid": "--on-solid",
  "chart-grid": "--chart-grid",
  "chart-axis": "--chart-axis",
  "chart-gain": "--chart-gain",
  "chart-loss": "--chart-loss",
  "chart-gain-zone": "--chart-gain-zone",
  "chart-loss-zone": "--chart-loss-zone",
  "chart-series-1": "--chart-series-1",
  "chart-series-2": "--chart-series-2",
  "chart-crosshair": "--chart-crosshair",
  "chart-cat-1": "--chart-cat-1",
  "chart-cat-2": "--chart-cat-2",
  "chart-cat-3": "--chart-cat-3",
  "chart-cat-4": "--chart-cat-4",
  "chart-cat-5": "--chart-cat-5",
  "chart-cat-6": "--chart-cat-6",
  reader: "--reader-bg",
  "reader-ink": "--reader-ink",
  "reader-muted": "--reader-muted",
  "reader-line": "--reader-line",
};

for (const [name, ref] of Object.entries(COLORS)) {
  if (!(ref in vars)) throw new Error(`Utility "${name}" points to missing var ${ref}`);
}

const block = `${START}
/* Defaults = "grafito" (:root) + "blanco" (Papel, html[data-theme="blanco"]).
   ThemeEffect + the slim inline boot script override these per theme (lib/themes.ts::getThemeVars).
   Do not edit by hand: run scripts/generate-theme-css.mjs.
   NO color-mix() with var()s here: Lightning CSS resolves it at build time. */
:root {
  --glass: var(--surface);
${Object.entries(vars)
  .map(([k, v]) => `  ${k}: ${v};`)
  .join("\n")}
}

html[data-theme="blanco"] {
  --glass: var(--surface);
${Object.entries(papelVars)
  .map(([k, v]) => `  ${k}: ${v};`)
  .join("\n")}
}

@theme inline {
${Object.entries(COLORS)
  .map(([name, ref]) => `  --color-${name}: var(${ref});`)
  .join("\n")}
  --font-sans: var(--font-geist-sans);
  --font-mono: var(--font-geist-mono);
}
${END}`;

const css = readFileSync(CSS_PATH, "utf8");
const s = css.indexOf(START);
const e = css.indexOf(END);
if (s === -1 || e === -1) throw new Error("Markers not found in app/globals.css");
writeFileSync(CSS_PATH, css.slice(0, s) + block + css.slice(e + END.length));
console.log(`globals.css theme block updated (${Object.keys(vars).length} vars, ${Object.keys(COLORS).length} utilities)`);
