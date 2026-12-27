/**
 * No-flash theming: ThemeEffect mirrors the resolved theme payload(s) into localStorage,
 * and an inline <head> script (see app/layout.tsx) re-applies them before first paint.
 * On Colibrí Finanzas hosts (`finanzas*` or fresh `/finanzas` visits), defaults to Papel
 * (`blanco`) or the visitor's Papel/Grafito choice so no green Bosque frame ever flashes.
 * See node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md
 */
import { getTheme, getThemePayload, type ThemePayload } from "./themes";

export const THEME_STORAGE_KEY = "bosque-theme";
export const FINANCE_LANDING_THEME_KEY = "colibri-finanzas-theme";
export const FINANCE_THEME_EVENT = "colibri:finance-theme-change";

export type FinanceLandingThemeId = "blanco" | "grafito";

export type ThemeMirror =
  | { auto: false; p: ThemePayload }
  | { auto: true; light: ThemePayload; dark: ThemePayload };

const PAPEL_PAYLOAD = getThemePayload(getTheme("blanco"));
const GRAFITO_PAYLOAD = getThemePayload(getTheme("grafito"));

/** Applies a payload to <html>. Kept dependency-free so it can be stringified for the inline script. */
export function applyThemePayload(p: ThemePayload, root: HTMLElement = document.documentElement) {
  root.setAttribute("data-theme", p.id);
  root.setAttribute("data-theme-mode", p.mode);
  root.setAttribute("data-theme-style", p.style);
  root.style.colorScheme = p.mode;
  for (const key in p.vars) root.style.setProperty(key, p.vars[key]);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", p.color);
}

export function readFinanceLandingTheme(): FinanceLandingThemeId {
  if (typeof window === "undefined") return "grafito";
  try {
    const raw = window.localStorage.getItem(FINANCE_LANDING_THEME_KEY);
    return raw === "blanco" ? "blanco" : "grafito";
  } catch {
    return "grafito";
  }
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

/** Inline, render-blocking script body. Must stay ES5-safe and never throw. */
export const THEME_BOOT_SCRIPT = `(function(){try{var h=(window.location.hostname||"").toLowerCase();var pt=(window.location.pathname||"").toLowerCase();var fh=${JSON.stringify(
  CONFIGURED_FINANCE_HOSTS
)};var isFinHost=h.indexOf("finanzas")===0||fh.indexOf(h)!==-1;var isFinPath=pt==="/finanzas"||pt.indexOf("/finanzas/")===0;var s=JSON.parse(localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY
)})||"null");var p=null;if(s){p=s.auto?(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?s.dark:s.light):s.p;if(isFinHost&&p&&(p.id==="bosque"||p.style==="immersive")){p=null;}}if(!p&&(isFinHost||isFinPath)){var fp=localStorage.getItem(${JSON.stringify(
  FINANCE_LANDING_THEME_KEY
)});p=fp==="blanco"?${JSON.stringify(PAPEL_PAYLOAD)}:${JSON.stringify(
  GRAFITO_PAYLOAD
)};}if(!p){p=${JSON.stringify(
  GRAFITO_PAYLOAD
)};}if(!p||!p.vars)return;var r=document.documentElement;r.setAttribute("data-theme",p.id);r.setAttribute("data-theme-mode",p.mode);r.setAttribute("data-theme-style",p.style);r.style.colorScheme=p.mode;for(var k in p.vars){r.style.setProperty(k,p.vars[k]);}var m=document.querySelector('meta[name="theme-color"]');if(m&&p.color)m.setAttribute("content",p.color);}catch(e){}})();`;

export function writeThemeMirror(mirror: ThemeMirror) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(mirror));
  } catch {
    /* storage full or unavailable: theme still applies, only the no-flash boot is lost */
  }
}
