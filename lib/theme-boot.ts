/**
 * No-flash theming: ThemeEffect mirrors the resolved theme payload(s) into localStorage,
 * and a slim inline <head> script (see app/layout.tsx) re-applies them before first paint.
 * Because Grafito (`:root`) and Papel (`html[data-theme="blanco"]`) live in globals.css,
 * the boot script stays < 1.5 KB instead of embedding 14+ KB of duplicated JSON variables.
 * On Colibrí Finanzas hosts (`finanzas*` or fresh `/finanzas` visits), defaults to pure
 * Notion-style monochrome Papel (light) with instant 1-click switching to Grafito (dark).
 * See node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md
 */
import { getTheme, getThemePayload, type ThemePayload } from "./themes";

export const THEME_STORAGE_KEY = "bosque-theme";
export const FINANCE_LANDING_THEME_KEY = "colibri-finanzas-theme";
export const FINANCE_THEME_EVENT = "colibri:finance-theme-change";

export type FinanceLandingThemeId = "blanco" | "grafito";

export const DEFAULT_FINANCE_THEME: FinanceLandingThemeId = "blanco";

export type ThemeMirror =
  | { auto: false; p: ThemePayload }
  | { auto: true; light: ThemePayload; dark: ThemePayload };

const PAPEL_THEME = getTheme("blanco");
const GRAFITO_THEME = getTheme("grafito");
const PAPEL_PAYLOAD = getThemePayload(PAPEL_THEME);
const GRAFITO_PAYLOAD = getThemePayload(GRAFITO_THEME);

/** Applies a payload to <html>. Skips redundant 120-var writes when already applied. */
export function applyThemePayload(p: ThemePayload, root: HTMLElement = document.documentElement) {
  const alreadyApplied =
    root.getAttribute("data-theme") === p.id &&
    root.getAttribute("data-theme-mode") === p.mode &&
    root.style.getPropertyValue("--forest-deep") === p.vars["--forest-deep"];
  if (alreadyApplied) return;

  root.setAttribute("data-theme", p.id);
  root.setAttribute("data-theme-mode", p.mode);
  root.setAttribute("data-theme-style", p.style);
  root.style.colorScheme = p.mode;
  for (const key in p.vars) root.style.setProperty(key, p.vars[key]);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", p.color);
}

export function readFinanceLandingTheme(): FinanceLandingThemeId {
  if (typeof window === "undefined") return DEFAULT_FINANCE_THEME;
  try {
    const saved = window.localStorage.getItem(FINANCE_LANDING_THEME_KEY);
    if (saved === "grafito" || saved === "blanco") return saved;
  } catch {
    /* ignore restricted storage */
  }
  return DEFAULT_FINANCE_THEME;
}

export function writeFinanceLandingTheme(id: FinanceLandingThemeId) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FINANCE_LANDING_THEME_KEY, id);
  } catch {
    /* ignore storage quota or privacy restrictions */
  }
  applyThemePayload(id === "grafito" ? GRAFITO_PAYLOAD : PAPEL_PAYLOAD);
  window.dispatchEvent(new CustomEvent(FINANCE_THEME_EVENT, { detail: id }));
}

const CONFIGURED_FINANCE_HOSTS = (process.env.NEXT_PUBLIC_FINANCE_HOSTS ?? "")
  .split(",")
  .map((h) => h.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").split(":")[0] ?? "")
  .filter(Boolean);

/**
 * Slim inline, render-blocking script body (< 1.5 KB). Must stay ES5-safe and never throw.
 * Uses CSS-resident :root (grafito) and html[data-theme="blanco"] (Papel) for instant zero-JSON boot,
 * defaulting Colibrí Finanzas to monochrome Papel (light) unless the visitor picked Grafito.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var h=(window.location.hostname||"").toLowerCase();var pt=(window.location.pathname||"").toLowerCase();var fh=${JSON.stringify(
  CONFIGURED_FINANCE_HOSTS
)};var isFinHost=h.indexOf("finanzas")===0||fh.indexOf(h)!==-1;var isFinPath=pt==="/finanzas"||pt.indexOf("/finanzas/")===0;var r=document.documentElement;var m=document.querySelector('meta[name="theme-color"]');var ft=localStorage.getItem(${JSON.stringify(
  FINANCE_LANDING_THEME_KEY
)});var s=JSON.parse(localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY
)})||"null");var p=null;if(s){p=s.auto?(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?s.dark:s.light):s.p;if(isFinHost&&p&&(p.id!=="blanco"&&p.id!=="grafito"&&p.id!=="obsidiana")){p=null;}}if(!p&&(isFinHost||isFinPath)){var id=ft==="grafito"?"grafito":"blanco";var md=id==="grafito"?"dark":"light";r.setAttribute("data-theme",id);r.setAttribute("data-theme-mode",md);r.setAttribute("data-theme-style","flat");r.style.colorScheme=md;if(m)m.setAttribute("content",id==="grafito"?${JSON.stringify(
  GRAFITO_THEME.themeColor
)}:${JSON.stringify(
  PAPEL_THEME.themeColor
)});return;}if(!p)return;r.setAttribute("data-theme",p.id);r.setAttribute("data-theme-mode",p.mode);r.setAttribute("data-theme-style",p.style);r.style.colorScheme=p.mode;if(p.id!=="grafito"&&p.id!=="blanco"&&p.vars){for(var k in p.vars){r.style.setProperty(k,p.vars[k]);}}if(m&&p.color)m.setAttribute("content",p.color);}catch(e){}})();`;

export function writeThemeMirror(mirror: ThemeMirror) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(mirror));
  } catch {
    /* storage full or unavailable: theme still applies, only the no-flash boot is lost */
  }
}
