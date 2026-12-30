import type { ConcreteThemeId, ThemeId } from "./types";

/** Variables CSS (globals.css) que cambian según el tema elegido. */
export interface ThemeCssVars {
  "--forest-deep": string;
  "--forest-mid": string;
  "--forest-leaf": string;
  "--forest-light": string;
  "--surface": string;
  "--surface-raised": string;
  "--surface-soft": string;
  "--glass-border": string;
  "--text": string;
  "--text-muted": string;
  "--text-subtle": string;
  "--primary": string;
  "--primary-bright": string;
  "--line": string;
}

/** Colores usados por la escena 3D (Forest3D) para que el bosque cambie de tono con el tema. */
export interface ThemeForest3D {
  fogColor: string;
  fogDensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  dirColor: string;
  dirIntensity: number;
  dir2Color: string;
  dir2Intensity: number;
  pointColor: string;
  pointIntensity: number;
  foliage: string[];
  trunkColor: string;
  groundColor: string;
  groundEmissive: string;
  trailColor: string;
  trailEmissive: string;
  fireflyColor: string;
  /** Triple "r, g, b" (sin rgba()) usado para el glow de las luciérnagas y los rayos de luz. */
  fireflyGlowRgb: string;
  rayColor: string;
}

/**
 * immersive = glass cards over the living forest (video / 3D / SVG).
 * flat = solid surfaces, hairline borders, no forest (Notion / Antigravity feel).
 */
export type ThemeStyle = "immersive" | "flat";

export interface ThemeDef {
  id: ConcreteThemeId;
  label: string;
  description: string;
  swatch: [string, string, string];
  themeColor: string;
  /** Defaults to "dark". */
  mode?: "light" | "dark";
  /** Defaults to "immersive". */
  style?: ThemeStyle;
  /** Pure black, white & neutral grayscale palette (Notion editorial mode). */
  monochrome?: boolean;
  vars: ThemeCssVars;
  /** Only immersive themes render the 3D forest; flat themes may omit it. */
  forest3d?: ThemeForest3D;
}

export const THEMES: ThemeDef[] = [
  {
    id: "bosque",
    label: "Bosque",
    description: "Verde profundo de naturaleza. Cálido, terroso, el clásico de la app.",
    swatch: ["#071a12", "#22c55e", "#6ee7a5"],
    themeColor: "#071a12",
    vars: {
      "--forest-deep": "#071a12",
      "--forest-mid": "#0d2a1d",
      "--forest-leaf": "#22c55e",
      "--forest-light": "#6ee7a5",
      "--surface": "rgba(13, 42, 29, 0.9)",
      "--surface-raised": "rgba(16, 50, 35, 0.94)",
      "--surface-soft": "rgba(21, 61, 43, 0.78)",
      "--glass-border": "rgba(184, 203, 192, 0.24)",
      "--text": "#f5faf7",
      "--text-muted": "#b8cbc0",
      "--text-subtle": "#8fa79a",
      "--primary": "#22c55e",
      "--primary-bright": "#6ee7a5",
      "--line": "rgba(184, 203, 192, 0.2)",
    },
    forest3d: {
      fogColor: "#0a2116",
      fogDensity: 0.03,
      hemiSky: "#b6e8c9",
      hemiGround: "#0a2417",
      hemiIntensity: 0.85,
      ambientColor: "#2a6444",
      ambientIntensity: 0.5,
      dirColor: "#eafbe6",
      dirIntensity: 1.3,
      dir2Color: "#4d8a63",
      dir2Intensity: 0.34,
      pointColor: "#8ef2b2",
      pointIntensity: 4.4,
      foliage: ["#13492b", "#175c35", "#1c6b3d", "#207c46", "#155131", "#268f52", "#1a6b3a"],
      trunkColor: "#3d2716",
      groundColor: "#0f3d24",
      groundEmissive: "#052015",
      trailColor: "#26402a",
      trailEmissive: "#0f1e10",
      fireflyColor: "#e7c873",
      fireflyGlowRgb: "190, 242, 100",
      rayColor: "187, 247, 208",
    },
  },
  {
    id: "oceano",
    label: "Océano",
    description: "Azul y turquesa calmado, como mirar el mar. Ideal si el verde te resulta intenso.",
    swatch: ["#06131f", "#2dd4bf", "#7dd3fc"],
    themeColor: "#06131f",
    vars: {
      "--forest-deep": "#06131f",
      "--forest-mid": "#0d2740",
      "--forest-leaf": "#2dd4bf",
      "--forest-light": "#7dd3fc",
      "--surface": "rgba(13, 36, 56, 0.9)",
      "--surface-raised": "rgba(16, 45, 68, 0.94)",
      "--surface-soft": "rgba(21, 56, 82, 0.78)",
      "--glass-border": "rgba(173, 201, 214, 0.24)",
      "--text": "#eef7fb",
      "--text-muted": "#adc9d6",
      "--text-subtle": "#7fa0ae",
      "--primary": "#2dd4bf",
      "--primary-bright": "#67e8f9",
      "--line": "rgba(173, 201, 214, 0.2)",
    },
    forest3d: {
      fogColor: "#0a2434",
      fogDensity: 0.03,
      hemiSky: "#bfeaf5",
      hemiGround: "#07202f",
      hemiIntensity: 0.85,
      ambientColor: "#276076",
      ambientIntensity: 0.5,
      dirColor: "#eafbff",
      dirIntensity: 1.3,
      dir2Color: "#4d818a",
      dir2Intensity: 0.34,
      pointColor: "#7fe3f2",
      pointIntensity: 4.4,
      foliage: ["#0f4256", "#136076", "#137e8c", "#1b8fa0", "#0e5468", "#26a5b8", "#157691"],
      trunkColor: "#3a2e22",
      groundColor: "#0f3a4d",
      groundEmissive: "#052029",
      trailColor: "#254452",
      trailEmissive: "#0e1e24",
      fireflyColor: "#a5f3fc",
      fireflyGlowRgb: "125, 211, 252",
      rayColor: "165, 226, 247",
    },
  },
  {
    id: "lavanda",
    label: "Lavanda",
    description: "Violeta suave, asociado a la relajación y a bajar la ansiedad.",
    swatch: ["#140f22", "#a78bfa", "#c4b5fd"],
    themeColor: "#140f22",
    vars: {
      "--forest-deep": "#140f22",
      "--forest-mid": "#241a3a",
      "--forest-leaf": "#a78bfa",
      "--forest-light": "#c4b5fd",
      "--surface": "rgba(36, 26, 58, 0.9)",
      "--surface-raised": "rgba(44, 32, 70, 0.94)",
      "--surface-soft": "rgba(54, 40, 84, 0.78)",
      "--glass-border": "rgba(203, 191, 224, 0.24)",
      "--text": "#f6f3fb",
      "--text-muted": "#cbbfe0",
      "--text-subtle": "#9c8bb8",
      "--primary": "#a78bfa",
      "--primary-bright": "#c4b5fd",
      "--line": "rgba(203, 191, 224, 0.2)",
    },
    forest3d: {
      fogColor: "#1c1430",
      fogDensity: 0.03,
      hemiSky: "#d8cdf5",
      hemiGround: "#160f28",
      hemiIntensity: 0.85,
      ambientColor: "#4a3a72",
      ambientIntensity: 0.5,
      dirColor: "#f1ebfb",
      dirIntensity: 1.3,
      dir2Color: "#6c5a94",
      dir2Intensity: 0.34,
      pointColor: "#c9b6fa",
      pointIntensity: 4.4,
      foliage: ["#332259", "#402c6e", "#4d3684", "#5c3f9c", "#3a2868", "#6d4bb0", "#463079"],
      trunkColor: "#372a2e",
      groundColor: "#251a40",
      groundEmissive: "#100a1e",
      trailColor: "#332745",
      trailEmissive: "#150f22",
      fireflyColor: "#e9d5ff",
      fireflyGlowRgb: "196, 181, 253",
      rayColor: "216, 205, 245",
    },
  },
  {
    id: "atardecer",
    label: "Atardecer",
    description: "Ámbar y tierra cálidos, sensación de abrigo y seguridad.",
    swatch: ["#1a0f08", "#f59e0b", "#fbbf6d"],
    themeColor: "#1a0f08",
    vars: {
      "--forest-deep": "#1a0f08",
      "--forest-mid": "#2e1c0f",
      "--forest-leaf": "#f59e0b",
      "--forest-light": "#fbbf6d",
      "--surface": "rgba(46, 28, 15, 0.9)",
      "--surface-raised": "rgba(56, 35, 19, 0.94)",
      "--surface-soft": "rgba(68, 43, 24, 0.78)",
      "--glass-border": "rgba(227, 200, 168, 0.24)",
      "--text": "#fdf6ee",
      "--text-muted": "#e3c8a8",
      "--text-subtle": "#b8916a",
      "--primary": "#f59e0b",
      "--primary-bright": "#fbbf6d",
      "--line": "rgba(227, 200, 168, 0.2)",
    },
    forest3d: {
      fogColor: "#2a1810",
      fogDensity: 0.03,
      hemiSky: "#f6d9a8",
      hemiGround: "#20120a",
      hemiIntensity: 0.85,
      ambientColor: "#79501f",
      ambientIntensity: 0.5,
      dirColor: "#fff0d8",
      dirIntensity: 1.3,
      dir2Color: "#9c6f3f",
      dir2Intensity: 0.34,
      pointColor: "#ffcf87",
      pointIntensity: 4.4,
      foliage: ["#5a3a15", "#78501a", "#8c611e", "#a67424", "#6b4718", "#c08a30", "#7a531c"],
      trunkColor: "#3d2314",
      groundColor: "#432711",
      groundEmissive: "#1c0f06",
      trailColor: "#4a3018",
      trailEmissive: "#1e130a",
      fireflyColor: "#ffe3a3",
      fireflyGlowRgb: "251, 191, 109",
      rayColor: "246, 217, 168",
    },
  },
  {
    id: "noche",
    label: "Noche serena",
    description: "Índigo muy oscuro y sobrio, poca estimulación visual para momentos de sobrecarga.",
    swatch: ["#05060f", "#6366f1", "#a5b4fc"],
    themeColor: "#05060f",
    vars: {
      "--forest-deep": "#05060f",
      "--forest-mid": "#0d1024",
      "--forest-leaf": "#6366f1",
      "--forest-light": "#a5b4fc",
      "--surface": "rgba(13, 16, 36, 0.9)",
      "--surface-raised": "rgba(17, 21, 45, 0.94)",
      "--surface-soft": "rgba(22, 27, 56, 0.78)",
      "--glass-border": "rgba(183, 188, 219, 0.24)",
      "--text": "#eef0fb",
      "--text-muted": "#b7bcdb",
      "--text-subtle": "#7f86ad",
      "--primary": "#6366f1",
      "--primary-bright": "#a5b4fc",
      "--line": "rgba(183, 188, 219, 0.2)",
    },
    forest3d: {
      fogColor: "#0a0c1e",
      fogDensity: 0.034,
      hemiSky: "#b7bdf0",
      hemiGround: "#08091c",
      hemiIntensity: 0.72,
      ambientColor: "#2c2f63",
      ambientIntensity: 0.42,
      dirColor: "#e4e6fb",
      dirIntensity: 1.05,
      dir2Color: "#4a4d86",
      dir2Intensity: 0.28,
      pointColor: "#a5b0f7",
      pointIntensity: 4.0,
      foliage: ["#181c40", "#20255a", "#282e6e", "#333a86", "#1e2350", "#3e4699", "#252b63"],
      trunkColor: "#221f30",
      groundColor: "#12142e",
      groundEmissive: "#070814",
      trailColor: "#1a1d3a",
      trailEmissive: "#0a0b18",
      fireflyColor: "#c7d2fe",
      fireflyGlowRgb: "165, 180, 252",
      rayColor: "183, 189, 240",
    },
  },
  {
    id: "arena",
    label: "Arena suave",
    description: "Tono neutro y poco saturado, pensado para minimizar el ruido visual.",
    swatch: ["#14120f", "#a3977f", "#cfc3ab"],
    themeColor: "#14120f",
    vars: {
      "--forest-deep": "#14120f",
      "--forest-mid": "#211d18",
      "--forest-leaf": "#a3977f",
      "--forest-light": "#cfc3ab",
      "--surface": "rgba(33, 29, 24, 0.9)",
      "--surface-raised": "rgba(40, 35, 29, 0.94)",
      "--surface-soft": "rgba(49, 43, 36, 0.78)",
      "--glass-border": "rgba(206, 197, 181, 0.24)",
      "--text": "#f7f4ee",
      "--text-muted": "#cec5b5",
      "--text-subtle": "#9c9182",
      "--primary": "#a3977f",
      "--primary-bright": "#cfc3ab",
      "--line": "rgba(206, 197, 181, 0.2)",
    },
    forest3d: {
      fogColor: "#1c1813",
      fogDensity: 0.03,
      hemiSky: "#d9d0bc",
      hemiGround: "#14120e",
      hemiIntensity: 0.78,
      ambientColor: "#4f4638",
      ambientIntensity: 0.48,
      dirColor: "#f5efe2",
      dirIntensity: 1.2,
      dir2Color: "#6b6152",
      dir2Intensity: 0.3,
      pointColor: "#cbbea3",
      pointIntensity: 3.8,
      foliage: ["#3a3428", "#4a4232", "#59503b", "#665c44", "#433c2d", "#726650", "#4d4534"],
      trunkColor: "#332c22",
      groundColor: "#2c2620",
      groundEmissive: "#12100c",
      trailColor: "#38312a",
      trailEmissive: "#16130f",
      fireflyColor: "#efe6d4",
      fireflyGlowRgb: "207, 195, 171",
      rayColor: "217, 208, 188",
    },
  },
  {
    /* Same id as the former "Blanco" so saved preferences migrate for free. */
    id: "blanco",
    label: "Papel",
    description:
      "Blanco y negro puro estilo Notion: papel limpio, tinta negra y cero distracciones.",
    swatch: ["#ffffff", "#191919", "#73726c"],
    themeColor: "#ffffff",
    mode: "light",
    style: "flat",
    monochrome: true,
    vars: {
      "--forest-deep": "#ffffff",
      "--forest-mid": "#f7f6f3",
      "--forest-leaf": "#191919",
      "--forest-light": "#191919",
      "--surface": "#ffffff",
      "--surface-raised": "#ffffff",
      "--surface-soft": "#f1f1ef",
      "--glass-border": "rgba(25, 25, 25, 0.1)",
      "--text": "#191919",
      "--text-muted": "#55534e",
      "--text-subtle": "#615f59",
      "--primary": "#191919",
      "--primary-bright": "#191919",
      "--line": "rgba(25, 25, 25, 0.09)",
    },
  },
  {
    id: "lino",
    label: "Lino",
    description:
      "Papel alabastro cálido con acento salvia sobrio. Luz suave sin destello blanco para sesiones largas.",
    swatch: ["#f6f4ee", "#23201c", "#276347"],
    themeColor: "#f6f4ee",
    mode: "light",
    style: "flat",
    vars: {
      "--forest-deep": "#f6f4ee",
      "--forest-mid": "#efece4",
      "--forest-leaf": "#276347",
      "--forest-light": "#276347",
      "--surface": "#fcfbf8",
      "--surface-raised": "#ffffff",
      "--surface-soft": "#efece4",
      "--glass-border": "rgba(35, 32, 28, 0.11)",
      "--text": "#23201c",
      "--text-muted": "#524d45",
      "--text-subtle": "#655f55",
      "--primary": "#276347",
      "--primary-bright": "#276347",
      "--line": "rgba(35, 32, 28, 0.09)",
    },
  },
  {
    id: "grafito",
    label: "Grafito",
    description:
      "Negro carbón monocromático estilo Notion oscuro con tinta marfil y bordes finos.",
    swatch: ["#141414", "#f3f3f2", "#8e8e8a"],
    themeColor: "#141414",
    mode: "dark",
    style: "flat",
    monochrome: true,
    vars: {
      "--forest-deep": "#141414",
      "--forest-mid": "#1a1a1a",
      "--forest-leaf": "#f3f3f2",
      "--forest-light": "#ffffff",
      "--surface": "#1b1b1b",
      "--surface-raised": "#222222",
      "--surface-soft": "#2a2a2a",
      "--glass-border": "rgba(255, 255, 255, 0.1)",
      "--text": "#f3f3f2",
      "--text-muted": "#b0b0ac",
      "--text-subtle": "#969691",
      "--primary": "#f3f3f2",
      "--primary-bright": "#ffffff",
      "--line": "rgba(255, 255, 255, 0.09)",
    },
  },
  {
    id: "obsidiana",
    label: "Obsidiana",
    description:
      "Negro profundo OLED en blanco y negro puro. Máxima nitidez nocturna sin color.",
    swatch: ["#08090a", "#f5f5f4", "#969691"],
    themeColor: "#08090a",
    mode: "dark",
    style: "flat",
    monochrome: true,
    vars: {
      "--forest-deep": "#08090a",
      "--forest-mid": "#101011",
      "--forest-leaf": "#ededeb",
      "--forest-light": "#ffffff",
      "--surface": "#121213",
      "--surface-raised": "#19191a",
      "--surface-soft": "#222224",
      "--glass-border": "rgba(255, 255, 255, 0.09)",
      "--text": "#f5f5f4",
      "--text-muted": "#b0b0ac",
      "--text-subtle": "#969691",
      "--primary": "#ededeb",
      "--primary-bright": "#ffffff",
      "--line": "rgba(255, 255, 255, 0.08)",
    },
  },
  {
    id: "pizarra",
    label: "Pizarra",
    description:
      "Carbón piedra cálido con tinta marfil y acento arena. Estética editorial muy tranquila.",
    swatch: ["#11100f", "#f2efe9", "#d4a359"],
    themeColor: "#11100f",
    mode: "dark",
    style: "flat",
    vars: {
      "--forest-deep": "#11100f",
      "--forest-mid": "#181614",
      "--forest-leaf": "#d4a359",
      "--forest-light": "#e6be7a",
      "--surface": "#1a1816",
      "--surface-raised": "#211f1c",
      "--surface-soft": "#282521",
      "--glass-border": "rgba(242, 239, 233, 0.1)",
      "--text": "#f2efe9",
      "--text-muted": "#b3aba0",
      "--text-subtle": "#9c9489",
      "--primary": "#d4a359",
      "--primary-bright": "#e6be7a",
      "--line": "rgba(242, 239, 233, 0.08)",
    },
  },
];

/** Theme the "auto" preference resolves to, per OS color scheme. */
export const AUTO_THEME = { light: "blanco", dark: "grafito" } as const satisfies Record<
  "light" | "dark",
  ConcreteThemeId
>;

export function resolveThemeId(id: ThemeId | undefined, prefersDark: boolean): ConcreteThemeId {
  if (id === "auto") return prefersDark ? AUTO_THEME.dark : AUTO_THEME.light;
  return id && THEMES.some((t) => t.id === id) ? id : "grafito";
}

export function getTheme(id: ThemeId | undefined, prefersDark = false): ThemeDef {
  const resolved = resolveThemeId(id, prefersDark);
  return THEMES.find((t) => t.id === resolved) ?? THEMES[0];
}

export function themeMode(theme: ThemeDef): "light" | "dark" {
  return theme.mode ?? "dark";
}

export function themeStyle(theme: ThemeDef): ThemeStyle {
  return theme.style ?? "immersive";
}

/** 3D palette with a safe fallback for flat themes (which never render the forest). */
export function getForest3D(theme: ThemeDef): ThemeForest3D {
  return theme.forest3d ?? (THEMES[0].forest3d as ThemeForest3D);
}

/* ——— Color math ——— */

type Rgba = [number, number, number, number];

function parseColor(input: string): Rgba {
  const c = input.trim();
  if (c.startsWith("#")) {
    const clean = c.slice(1);
    const full = clean.length === 3 ? clean.split("").map((x) => x + x).join("") : clean;
    const n = parseInt(full.slice(0, 6), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return [parts[0], parts[1], parts[2], parts[3] ?? 1];
  }
  throw new Error(`Unsupported color: ${input}`);
}

function toHex([r, g, b]: Rgba): string {
  return `#${[r, g, b].map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`;
}

/** Composites a (possibly translucent) color over an opaque background → opaque hex. */
export function blendOver(fg: string, bg: string): string {
  const [fr, fg2, fb, fa] = parseColor(fg);
  const [br, bgG, bb] = parseColor(bg);
  return toHex([fr * fa + br * (1 - fa), fg2 * fa + bgG * (1 - fa), fb * fa + bb * (1 - fa), 1]);
}

function rgba(color: string, a: number): string {
  const [r, g, b] = parseColor(color);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** Mixes a hex with black (pct% of the original color). */
function darken(hex: string, pct: number): string {
  const [r, g, b] = parseColor(hex);
  const f = pct / 100;
  return `rgb(${Math.round(r * f)}, ${Math.round(g * f)}, ${Math.round(b * f)})`;
}

function luminance(color: string): number {
  const [r, g, b] = parseColor(color).map((v, i) => {
    if (i === 3) return v;
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio between two opaque colors. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Prefers white when it passes AA (4.5:1); otherwise the candidate with the best contrast. */
function pickOnColor(bg: string, dark: string): string {
  if (contrastRatio("#ffffff", bg) >= 4.5) return "#ffffff";
  return contrastRatio(dark, bg) > contrastRatio("#ffffff", bg) ? dark : "#ffffff";
}

/* ——— Semantic tokens ——— */

/**
 * Existing Calendar category hexes (features/calendar/types.ts::CALENDAR_CATEGORY_META),
 * ordered for maximum hue separation between adjacent donut slices in monochrome Notion themes.
 */
const MONO_CALENDAR_CHART_CATS = [
  "#38bdf8", // Empresa (sky)
  "#f59e0b", // Finanzas (amber)
  "#22c55e", // Enfoque (green)
  "#a78bfa", // Personal (violet)
  "#eab308", // Espiritual (yellow)
  "#34d399", // Salud (emerald)
] as const;

const STATUS = {
  dark: { success: "#4ade80", warning: "#f0b95b", danger: "#ff8da0", info: "#7dd3fc", spiritual: "#e7c873" },
  flatDark: { success: "#7db89c", warning: "#d4b178", danger: "#d98d96", info: "#8daec8", spiritual: "#cab892" },
  light: { success: "#166534", warning: "#854d0e", danger: "#b4232c", info: "#155e96", spiritual: "#8a5a00" },
  /* Monochrome Notion themes reuse Calendar hues + pure red (R1); Papel success >= 6.5:1 on surface-soft and warning uses AAA amber-brown (>= 7:1 on warning-soft). */
  monoLight: { success: "#166534", warning: "#78350f", danger: "#c81e1e", info: "#0369a1", spiritual: "#3b3a36" },
  monoDark: { success: "#4ade80", warning: "#fde047", danger: "#f87171", info: "#38bdf8", spiritual: "#d4d4d0" },
} as const;

/** Solid status fills keep white text at ≥ 5:1 in every theme. */
const STATUS_SOLID = { success: "#15803d", warning: "#b45309", danger: "#be123c", info: "#0369a1" } as const;
const STATUS_SOLID_FLAT_DARK = { success: "#2d6a53", warning: "#9a6725", danger: "#a63d4d", info: "#2e5f85" } as const;
const STATUS_SOLID_MONO = { success: "#15803d", warning: "#b45309", danger: "#b91c1c", info: "#0369a1" } as const;

/**
 * Every CSS variable a theme resolves to: base palette + derived atmosphere + semantic roles.
 * Computed in JS — NOT with color-mix() in CSS — because Turbopack's minifier (Lightning CSS)
 * resolves color-mix() with var()s at build time using :root values, freezing the color and
 * breaking live theme switching. Plain var()s update correctly.
 */
export function getThemeVars(theme: ThemeDef): Record<string, string> {
  const v = theme.vars;
  const isLight = themeMode(theme) === "light";
  const isFlat = themeStyle(theme) === "flat";
  const isMono = Boolean(theme.monochrome);
  const isFlatDark = isFlat && !isLight;
  const canvas = v["--forest-deep"];
  const text = v["--text"];
  const primary = v["--primary"];
  const status = isMono
    ? isLight
      ? STATUS.monoLight
      : STATUS.monoDark
    : isLight
      ? STATUS.light
      : isFlatDark
        ? STATUS.flatDark
        : STATUS.dark;
  const statusSolid = isMono
    ? STATUS_SOLID_MONO
    : isFlatDark
      ? STATUS_SOLID_FLAT_DARK
      : STATUS_SOLID;

  const surface1 = blendOver(v["--surface"], canvas);
  const surfaceRaised = blendOver(v["--surface-raised"], canvas);
  const surfaceSoft = blendOver(v["--surface-soft"], canvas);
  const onPrimary = pickOnColor(primary, isLight ? text : canvas);
  const softA = isMono ? (isLight ? 0.07 : 0.09) : isLight ? 0.09 : isFlatDark ? 0.08 : 0.13;
  const lineA = isMono ? 0.22 : isLight ? 0.28 : isFlatDark ? 0.22 : 0.34;
  const monoGainChart = isLight ? "#16a34a" : "#22c55e";
  const monoLossChart = isLight ? "#ef4444" : "#f87171";

  const semantic: Record<string, string> = {
    /* Surfaces */
    "--surface-1": surface1,
    "--surface-raised-solid": surfaceRaised,
    "--surface-soft-solid": surfaceSoft,
    "--surface-sunken": isLight ? rgba(text, 0.045) : "rgba(0, 0, 0, 0.22)",
    "--surface-hover": rgba(text, isLight ? 0.05 : 0.06),
    "--overlay-scrim": isLight ? "rgba(15, 15, 15, 0.35)" : "rgba(0, 0, 0, 0.6)",
    "--line-strong": rgba(text, isLight ? 0.2 : 0.22),
    "--nav-bg": isFlat ? canvas : rgba(canvas, 0.96),
    "--sidebar-bg": isFlat ? v["--forest-mid"] : rgba(canvas, 0.94),
    "--input-bg": isLight ? "#ffffff" : isFlat ? surface1 : rgba(canvas, 0.72),
    "--input-border": isLight
      ? rgba(text, 0.48)
      : isFlatDark
        ? rgba(text, 0.42)
        : rgba(text, 0.45),

    /* Brand accent (restrained Colibrí quetzal-teal in monochrome themes; theme primary elsewhere) */
    "--brand-accent": isMono
      ? isLight
        ? "#0f766e"
        : "#2dd4bf"
      : isLight
        ? primary
        : v["--primary-bright"],
    "--brand-accent-soft": isMono
      ? isLight
        ? "rgba(15, 118, 110, 0.1)"
        : "rgba(45, 212, 191, 0.12)"
      : rgba(primary, 0.1),
    "--brand-accent-line": isMono
      ? isLight
        ? "rgba(15, 118, 110, 0.3)"
        : "rgba(45, 212, 191, 0.32)"
      : isLight
        ? rgba(primary, 0.28)
        : rgba(v["--primary-bright"], 0.28),

    /* Cards & controls (shape differs between immersive and flat) */
    "--card-bg": isFlat ? surface1 : `linear-gradient(155deg, ${v["--surface-raised"]}, ${v["--surface"]})`,
    "--card-blur": isFlat ? "none" : "blur(20px) saturate(1.08)",
    "--card-shadow": isFlat
      ? isLight
        ? "0 1px 2px rgba(17, 22, 28, 0.045), 0 1px 3px rgba(17, 22, 28, 0.025)"
        : "inset 0 1px 0 rgba(255, 255, 255, 0.04)"
      : isLight
        ? "0 8px 28px rgba(15, 15, 15, 0.08)"
        : "inset 0 1px 0 rgba(245, 250, 247, 0.08), 0 12px 38px rgba(0, 0, 0, 0.34)",
    "--card-shadow-hover": isFlat
      ? isLight
        ? "0 2px 8px rgba(17, 22, 28, 0.075)"
        : "inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 0 0 1px rgba(255, 255, 255, 0.06)"
      : "0 16px 44px rgba(0, 0, 0, 0.4)",
    "--pop-shadow": isLight ? "0 12px 40px rgba(15, 15, 15, 0.14)" : "0 16px 48px rgba(0, 0, 0, 0.5)",
    "--radius-card": isFlat ? "0.75rem" : "1.25rem",
    "--radius-control": isFlat ? "0.5rem" : "0.9rem",
    "--check-bg": isFlat || isLight ? surface1 : rgba(surfaceRaised, 0.42),

    /* Accent */
    "--on-primary": onPrimary,
    "--on-primary-soft": rgba(onPrimary, 0.18),
    "--btn-primary-bg": isFlat ? primary : `linear-gradient(135deg, ${primary}, ${darken(primary, isLight ? 88 : 78)})`,
    "--focus-ring": isLight ? primary : isFlatDark ? "#9aa4b2" : v["--primary-bright"],

    /* Status */
    "--success": status.success,
    "--success-soft": isMono
      ? isLight
        ? "rgba(34, 197, 94, 0.1)"
        : "rgba(34, 197, 94, 0.11)"
      : rgba(status.success, softA),
    "--success-line": isMono
      ? isLight
        ? "rgba(34, 197, 94, 0.2)"
        : "rgba(74, 222, 128, 0.2)"
      : rgba(status.success, lineA),
    "--success-solid": statusSolid.success,
    "--warning": status.warning,
    "--warning-accent": isMono ? (isLight ? "#d97706" : "#fde047") : status.warning,
    "--warning-soft": isMono
      ? isLight
        ? "rgba(250, 204, 21, 0.22)"
        : "rgba(250, 204, 21, 0.12)"
      : rgba(status.warning, softA),
    "--warning-line": isMono
      ? isLight
        ? "rgba(234, 179, 8, 0.28)"
        : "rgba(250, 204, 21, 0.22)"
      : rgba(status.warning, lineA),
    "--warning-solid": statusSolid.warning,
    "--danger-text": status.danger,
    "--danger-soft": isMono
      ? isLight
        ? "rgba(239, 68, 68, 0.09)"
        : "rgba(239, 68, 68, 0.12)"
      : rgba(status.danger, softA),
    "--danger-line": isMono
      ? isLight
        ? "rgba(239, 68, 68, 0.18)"
        : "rgba(248, 113, 113, 0.2)"
      : rgba(status.danger, lineA),
    "--danger-solid": statusSolid.danger,
    "--danger": isMono ? monoLossChart : isLight ? statusSolid.danger : isFlatDark ? "#c26c78" : "#e05268",
    "--danger-deep": isMono ? (isLight ? "#991b1b" : "#7f1d1d") : isLight ? "#9f1239" : "#6f2634",
    "--info": status.info,
    "--info-soft": isMono
      ? "rgba(56, 189, 248, 0.11)"
      : rgba(status.info, softA),
    "--info-line": isMono
      ? isLight
        ? "rgba(56, 189, 248, 0.22)"
        : "rgba(56, 189, 248, 0.2)"
      : rgba(status.info, lineA),
    "--info-solid": statusSolid.info,
    "--on-solid": "#ffffff",

    /* Spiritual (Palabra, Diario, Verdades) */
    "--spiritual": status.spiritual,
    "--spiritual-soft": rgba(status.spiritual, isLight ? 0.1 : 0.16),
    "--spiritual-line": rgba(status.spiritual, isLight ? 0.3 : 0.34),
    "--card-spiritual-bg": isFlat
      ? surface1
      : isLight
        ? "linear-gradient(155deg, #fffaf0, #ffffff)"
        : "linear-gradient(155deg, rgba(61, 52, 29, 0.94), rgba(25, 39, 27, 0.94))",

    /* Panic / destructive buttons */
    "--panic-bg": isMono
      ? "#b91c1c"
      : isLight || isFlat
        ? "linear-gradient(135deg, #be123c, #9f1239)"
        : "linear-gradient(135deg, rgba(111, 38, 52, 0.96), rgba(64, 27, 36, 0.96))",
    "--panic-border": isMono
      ? isLight
        ? "rgba(185, 28, 28, 0.45)"
        : "rgba(248, 113, 113, 0.45)"
      : isLight
        ? "rgba(159, 18, 57, 0.55)"
        : "rgba(224, 82, 104, 0.58)",
    "--panic-ink": isMono ? "#ffffff" : "#fff4f5",
    "--btn-danger-bg": isMono
      ? "#b91c1c"
      : "linear-gradient(135deg, #be123c, #9f1239)",

    /* Charts (trading, progress, finance) */
    "--chart-grid": v["--line"],
    "--chart-axis": v["--text-subtle"],
    "--chart-gain": isMono ? monoGainChart : isFlatDark ? "#76a892" : status.success,
    "--chart-loss": isMono ? monoLossChart : isFlatDark ? "#bf8189" : status.danger,
    "--chart-gain-zone": rgba(
      isMono ? monoGainChart : isFlatDark ? "#76a892" : status.success,
      isMono ? 0.08 : isLight ? 0.08 : 0.06
    ),
    "--chart-loss-zone": rgba(
      isMono ? monoLossChart : isFlatDark ? "#bf8189" : status.danger,
      isMono ? 0.08 : isLight ? 0.08 : 0.06
    ),
    "--chart-series-1": isMono ? (isLight ? "#191919" : "#ffffff") : isLight ? primary : isFlatDark ? "#d4dae3" : v["--primary-bright"],
    "--chart-series-2": isMono ? (isLight ? "#73726c" : "#969691") : isFlatDark ? "#8a9eb3" : status.info,
    "--chart-crosshair": v["--text-muted"],
    "--chart-cat-1": isMono ? MONO_CALENDAR_CHART_CATS[0] : isFlatDark ? "#d4dae3" : isLight ? "#1e293b" : primary,
    "--chart-cat-2": isMono ? MONO_CALENDAR_CHART_CATS[1] : isFlatDark ? "#8c9eb0" : isLight ? "#0f6b52" : status.info,
    "--chart-cat-3": isMono ? MONO_CALENDAR_CHART_CATS[2] : isFlatDark ? "#7fa697" : isLight ? "#476985" : status.warning,
    "--chart-cat-4": isMono ? MONO_CALENDAR_CHART_CATS[3] : isFlatDark ? "#baa68a" : isLight ? "#9c7340" : status.spiritual,
    "--chart-cat-5": isMono ? MONO_CALENDAR_CHART_CATS[4] : isFlatDark ? "#a294ab" : isLight ? "#6c5b7b" : status.danger,
    "--chart-cat-6": isMono ? MONO_CALENDAR_CHART_CATS[5] : isFlatDark ? "#c28c93" : isLight ? "#9f4a54" : status.info,

    /* Bible reader */
    "--reader-bg": isLight ? "#ffffff" : surfaceRaised,
    "--reader-ink": text,
    "--reader-muted": v["--text-subtle"],
    "--reader-line": v["--line"],

    /* Highlighter tints (keep reader ink on top) */
    "--hl-yellow": isLight ? "rgba(250, 204, 21, 0.4)" : "rgba(250, 204, 21, 0.28)",
    "--hl-green": isLight ? "rgba(34, 197, 94, 0.24)" : "rgba(74, 222, 128, 0.24)",
    "--hl-blue": isLight ? "rgba(56, 189, 248, 0.26)" : "rgba(56, 189, 248, 0.26)",
    "--hl-pink": isLight ? "rgba(244, 114, 182, 0.26)" : "rgba(244, 114, 182, 0.3)",
  };

  return { ...v, ...getAtmosphereVars(theme), ...semantic };
}

/** Forest atmosphere + accent alpha steps (legacy names kept for existing CSS). */
function getAtmosphereVars(theme: ThemeDef): Record<string, string> {
  const v = theme.vars;
  const forestDeep = v["--forest-deep"];
  const forestMid = v["--forest-mid"];
  const forestLight = v["--forest-light"];
  const primary = v["--primary"];
  const primaryBright = v["--primary-bright"];
  const text = v["--text"];

  if (themeMode(theme) === "light") {
    return {
      "--amb-sky-1": rgba(primaryBright, 0.12),
      "--amb-sky-2": rgba(primary, 0.08),
      "--amb-sky-3": rgba(forestLight, 0.1),
      "--amb-sky-top": forestDeep,
      "--amb-sky-bot1": forestMid,
      "--amb-sky-bot2": forestMid,
      "--amb-canopy-1": "rgba(255, 255, 255, 0.55)",
      "--amb-canopy-2": rgba(forestMid, 0.35),
      "--amb-canopy-1-sm": "rgba(255, 255, 255, 0.4)",
      "--amb-canopy-2-sm": rgba(forestMid, 0.25),
      "--amb-mist-1": rgba(forestDeep, 0.92),
      "--amb-mist-2": rgba(forestMid, 0.45),
      "--amb-mist-1-sm": rgba(forestDeep, 0.75),
      "--amb-mist-2-sm": rgba(forestMid, 0.3),
      "--amb-mist2": rgba(forestMid, 0.5),
      "--amb-rays": rgba(primaryBright, 0.06),
      "--amb-dust-cool": rgba(primary, 0.18),
      "--amb-dust-warm": rgba(text, 0.12),
      "--amb-vignette-edge": rgba(text, 0.06),
      "--amb-vignette-center": rgba(text, 0.03),
      "--amb-vignette-edge-sm": rgba(text, 0.05),
      "--amb-vignette-center-sm": rgba(text, 0.02),
      "--acc-14": rgba(primary, 0.12),
      "--acc-48": rgba(primary, 0.45),
      "--acc-30": rgba(primary, 0.28),
      "--acc-16": rgba(primary, 0.12),
      "--acc-45": rgba(primary, 0.4),
      "--acc-12": rgba(primary, 0.1),
      "--acc-08": rgba(primary, 0.06),
      "--acc-35": rgba(primary, 0.32),
      "--acc-13": rgba(primary, 0.12),
      "--primary-deep": darken(primary, 88),
      "--breath-border": rgba(primary, 0.65),
      "--breath-glow": rgba(primary, 0.15),
      "--breath-base": "rgba(255, 255, 255, 0.85)",
      "--video-scrim": `linear-gradient(180deg, ${rgba(forestDeep, 0.78)} 0%, ${rgba(forestDeep, 0.62)} 40%, ${rgba(forestDeep, 0.7)} 100%)`,
    };
  }

  return {
    "--amb-sky-1": rgba(forestLight, 0.45),
    "--amb-sky-2": rgba(primary, 0.22),
    "--amb-sky-3": rgba(forestLight, 0.2),
    "--amb-sky-top": darken(forestMid, 88),
    "--amb-sky-bot1": darken(forestDeep, 82),
    "--amb-sky-bot2": darken(forestDeep, 55),
    "--amb-canopy-1": rgba(forestDeep, 0.84),
    "--amb-canopy-2": rgba(forestMid, 0.46),
    "--amb-canopy-1-sm": rgba(forestDeep, 0.62),
    "--amb-canopy-2-sm": rgba(forestMid, 0.3),
    "--amb-mist-1": rgba(forestDeep, 0.88),
    "--amb-mist-2": rgba(forestMid, 0.35),
    "--amb-mist-1-sm": rgba(forestDeep, 0.68),
    "--amb-mist-2-sm": rgba(forestMid, 0.24),
    "--amb-mist2": rgba(forestMid, 0.4),
    "--amb-rays": rgba(forestLight, 0.04),
    "--amb-dust-cool": rgba(forestLight, 0.32),
    "--amb-dust-warm": rgba(text, 0.22),
    "--amb-vignette-edge": rgba(forestDeep, 0.18),
    "--amb-vignette-center": rgba(forestMid, 0.14),
    "--amb-vignette-edge-sm": rgba(forestDeep, 0.14),
    "--amb-vignette-center-sm": rgba(forestMid, 0.08),
    "--acc-14": rgba(primaryBright, 0.14),
    "--acc-48": rgba(primaryBright, 0.48),
    "--acc-30": rgba(primary, 0.3),
    "--acc-16": rgba(primary, 0.16),
    "--acc-45": rgba(primaryBright, 0.45),
    "--acc-12": rgba(primaryBright, 0.12),
    "--acc-08": rgba(primary, 0.08),
    "--acc-35": rgba(primaryBright, 0.35),
    "--acc-13": rgba(primary, 0.13),
    "--primary-deep": darken(primary, 78),
    "--breath-border": rgba(primaryBright, 0.72),
    "--breath-glow": rgba(primary, 0.2),
    "--breath-base": rgba(forestMid, 0.55),
    "--video-scrim": `linear-gradient(180deg, ${rgba(forestDeep, 0.72)} 0%, ${rgba(forestMid, 0.52)} 45%, ${rgba(forestDeep, 0.68)} 100%)`,
  };
}

/** Root attributes + variables for one resolved theme (shared by ThemeEffect and the no-flash script). */
export interface ThemePayload {
  id: ConcreteThemeId;
  mode: "light" | "dark";
  style: ThemeStyle;
  color: string;
  vars: Record<string, string>;
}

export function getThemePayload(theme: ThemeDef): ThemePayload {
  return {
    id: theme.id,
    mode: themeMode(theme),
    style: themeStyle(theme),
    color: theme.themeColor,
    vars: getThemeVars(theme),
  };
}
