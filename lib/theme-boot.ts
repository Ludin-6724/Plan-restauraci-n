/**
 * No-flash theming: ThemeEffect mirrors the resolved theme payload(s) into localStorage,
 * and an inline <head> script (see app/layout.tsx) re-applies them before first paint.
 * See node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md
 */
import type { ThemePayload } from "./themes";

export const THEME_STORAGE_KEY = "bosque-theme";

export type ThemeMirror =
  | { auto: false; p: ThemePayload }
  | { auto: true; light: ThemePayload; dark: ThemePayload };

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

/** Inline, render-blocking script body. Must stay ES5-safe and never throw. */
export const THEME_BOOT_SCRIPT = `(function(){try{var s=JSON.parse(localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY
)})||"null");if(!s)return;var p=s.auto?(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?s.dark:s.light):s.p;if(!p||!p.vars)return;var r=document.documentElement;r.setAttribute("data-theme",p.id);r.setAttribute("data-theme-mode",p.mode);r.setAttribute("data-theme-style",p.style);r.style.colorScheme=p.mode;for(var k in p.vars){r.style.setProperty(k,p.vars[k])}}catch(e){}})();`;

export function writeThemeMirror(mirror: ThemeMirror) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(mirror));
  } catch {
    /* storage full or unavailable: theme still applies, only the no-flash boot is lost */
  }
}
