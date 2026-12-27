// Theme guard: fails when UI code uses raw palette colors instead of semantic tokens.
// Raw classes (text-white, bg-emerald-500/20, dark:…) only look right on ONE theme and were
// the root cause of the old 170-rule "Blanco" patch layer. Use tokens instead:
//   text-ink | text-muted | text-subtle | text-on-primary | text-on-solid
//   bg-surface-1 | bg-surface-raised | bg-surface-soft | bg-sunken | bg-hover | bg-scrim
//   border-line | border-line-strong
//   {text|bg|border}-{success|warning|danger|info}[-soft|-line|-solid]  (danger text: text-danger-text)
//   chart-* (SVG), reader / reader-ink / reader-muted (Palabra), spiritual[-soft|-line]
// Escape hatch for a justified one-off: put `theme-guard-ignore` in a comment on the same line.
// Usage: node scripts/check-theme-tokens.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SCAN_DIRS = ["app", "components", "features"];
const EXTENSIONS = [".tsx", ".ts"];

/** Files allowed to hold literal colors, with the reason. */
const ALLOWLIST = new Map([
  ["components/forest", "3D/SVG forest scene paints with its own theme palette"],
  ["components/auth/LoginScreen.tsx", "public landing is always night-over-video by design"],
  ["components/theme/ThemePicker.tsx", "previews other themes with their own palettes"],
  ["features/calendar/types.ts", "user-chosen event category colors (data, not UI chrome)"],
  ["app/layout.tsx", "static <meta theme-color> default"],
  ["app/colibri/layout.tsx", "static <meta theme-color> default"],
  ["app/manifest.webmanifest", "PWA manifest colors"],
  ["app/(app)/finanzas/opengraph-image.tsx", "OpenGraph image rendered via next/og ImageResponse (no CSS vars)"],
]);

const PALETTE =
  "white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const UTIL =
  "text|bg|border|border-[trblxy]|ring|ring-offset|from|via|to|fill|stroke|divide|outline|shadow|accent|caret|decoration|placeholder";

const RULES = [
  {
    name: "raw palette class",
    re: new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:${UTIL})-(?:${PALETTE})(?:-\\d{2,3})?(?:\\/[\\d.\\[\\]]+)?(?![\\w-])`, "g"),
  },
  { name: "dark: variant (use a token instead)", re: /(?<![\w-])dark:[\w[\]/.#-]+/g },
  { name: "hex color literal", re: /(?<![\w&])#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?(?:[0-9a-fA-F]{2})?(?![\w-])/g },
  { name: "rgb()/rgba() literal", re: /\brgba?\(\s*\d/g },
];

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (entry === "node_modules" || entry === "__tests__" || entry.startsWith(".")) continue;
    if (statSync(full).isDirectory()) walk(full, out);
    else if (EXTENSIONS.some((ext) => full.endsWith(ext))) out.push(full);
  }
  return out;
}

const isAllowed = (rel) => [...ALLOWLIST.keys()].some((p) => rel === p || rel.startsWith(`${p}/`));

const violations = [];
for (const dir of SCAN_DIRS) {
  for (const file of walk(join(ROOT, dir))) {
    const rel = relative(ROOT, file);
    if (isAllowed(rel)) continue;
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (line.includes("theme-guard-ignore")) return;
      // Skip pure comment lines.
      const trimmed = line.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) return;
      for (const rule of RULES) {
        for (const m of line.matchAll(rule.re)) {
          violations.push(`${rel}:${i + 1}  ${rule.name}: ${m[0]}`);
        }
      }
    });
  }
}

if (violations.length) {
  console.error(violations.join("\n"));
  console.error(`\n✗ ${violations.length} theme-token violation(s). See header of scripts/check-theme-tokens.mjs.`);
  process.exit(1);
}
console.log("✓ No raw colors in UI code. All themes stay consistent.");
