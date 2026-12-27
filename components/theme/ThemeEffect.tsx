"use client";

import { useEffect } from "react";
import { useData } from "@/lib/data-context";
import { AUTO_THEME, getTheme, getThemePayload, themeMode } from "@/lib/themes";
import {
  applyThemePayload,
  FINANCE_LANDING_THEME_KEY,
  writeThemeMirror,
} from "@/lib/theme-boot";
import { useSaasSession } from "@/features/finance-saas/context/SaasSessionContext";
import { useResolvedTheme } from "./use-resolved-theme";

/**
 * Applies the chosen theme as CSS variables + data attributes on <html> (no remounts),
 * and mirrors it to localStorage so the inline boot script can paint it on the next load.
 * Lives inside DataProvider + SaasSessionProvider to respect Papel/Grafito defaults for Finanzas.
 */
export function ThemeEffect() {
  const { data, ready, user } = useData();
  const { session: saasSession, loading: saasLoading } = useSaasSession();
  const preference = data.profile.settings.theme;
  const theme = useResolvedTheme();

  useEffect(() => {
    // Before data or SaaS role loads, keep whatever the no-flash boot script painted.
    if (!ready || (user && saasLoading)) return;
    applyThemePayload(getThemePayload(theme));

    // Only write the authenticated `bosque-theme` mirror when signed in (so anonymous
    // visits to /finanzas never clobber the owner's saved Bosque preference).
    if (!user) return;
    const isSaasCustomer = Boolean(saasSession && !saasSession.isOwner);
    const effectivePref =
      isSaasCustomer && (!preference || preference === "bosque")
        ? theme.id
        : preference;

    if (isSaasCustomer) {
      try {
        window.localStorage.setItem(
          FINANCE_LANDING_THEME_KEY,
          themeMode(theme) === "dark" ? "grafito" : "blanco"
        );
      } catch {
        /* ignore restricted storage */
      }
    }

    writeThemeMirror(
      effectivePref === "auto"
        ? {
            auto: true,
            light: getThemePayload(getTheme(AUTO_THEME.light)),
            dark: getThemePayload(getTheme(AUTO_THEME.dark)),
          }
        : { auto: false, p: getThemePayload(theme) }
    );
  }, [ready, user, saasLoading, saasSession, theme, preference]);

  return null;
}
