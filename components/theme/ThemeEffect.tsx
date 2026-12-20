"use client";

import { useEffect } from "react";
import { useData } from "@/lib/data-context";
import { AUTO_THEME, getTheme, getThemePayload } from "@/lib/themes";
import { applyThemePayload, writeThemeMirror } from "@/lib/theme-boot";
import { useResolvedTheme } from "./use-resolved-theme";

/**
 * Applies the chosen theme as CSS variables + data attributes on <html> (no remounts),
 * and mirrors it to localStorage so the inline boot script can paint it on the next load.
 * Lives inside DataProvider to read profile.settings.theme.
 */
export function ThemeEffect() {
  const { data, ready } = useData();
  const preference = data.profile.settings.theme;
  const theme = useResolvedTheme();

  useEffect(() => {
    // Before data loads, settings hold defaults: keep whatever the boot script painted.
    if (!ready) return;
    applyThemePayload(getThemePayload(theme));
    writeThemeMirror(
      preference === "auto"
        ? {
            auto: true,
            light: getThemePayload(getTheme(AUTO_THEME.light)),
            dark: getThemePayload(getTheme(AUTO_THEME.dark)),
          }
        : { auto: false, p: getThemePayload(theme) }
    );
  }, [ready, theme, preference]);

  return null;
}
