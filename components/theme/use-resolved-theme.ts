"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useData } from "@/lib/data-context";
import { getTheme, type ThemeDef } from "@/lib/themes";
import { isFinanceHost } from "@/lib/pwa/host-manifest";
import {
  FINANCE_THEME_EVENT,
  readFinanceLandingTheme,
  type FinanceLandingThemeId,
} from "@/lib/theme-boot";
import { useSaasSession } from "@/features/finance-saas/context/SaasSessionContext";

const QUERY = "(prefers-color-scheme: dark)";

function subscribeDark(onChange: () => void) {
  const mq = window.matchMedia?.(QUERY);
  mq?.addEventListener("change", onChange);
  return () => mq?.removeEventListener("change", onChange);
}

const getDarkClient = () => window.matchMedia?.(QUERY).matches ?? false;
const getDarkServer = () => false;

function subscribeFinanceTheme(onChange: () => void) {
  window.addEventListener(FINANCE_THEME_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(FINANCE_THEME_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

const getFinanceThemeServer = (): FinanceLandingThemeId => "blanco";

const noopSubscribe = () => () => {};
const getIsFinanceHostClient = () =>
  typeof window !== "undefined" ? isFinanceHost(window.location.host) : false;
const getIsFinanceHostServer = () => false;

/** OS dark-mode preference, live (used by the "auto" theme). */
export function usePrefersDark(): boolean {
  return useSyncExternalStore(subscribeDark, getDarkClient, getDarkServer);
}

/** Visitor-chosen Papel/Grafito preference on Colibrí Finanzas surfaces. */
export function useFinanceLandingTheme(): FinanceLandingThemeId {
  return useSyncExternalStore(
    subscribeFinanceTheme,
    readFinanceLandingTheme,
    getFinanceThemeServer
  );
}

/**
 * The concrete theme in effect, with "auto" resolved against the OS preference.
 * On Colibrí Finanzas (unauthenticated finance surface or non-owner SaaS customers
 * who still have the inherited "bosque" default), defaults to Grafito or the visitor's Papel choice.
 */
export function useResolvedTheme(): ThemeDef {
  const { data, user } = useData();
  const { session: saasSession } = useSaasSession();
  const pathname = usePathname();
  const prefersDark = usePrefersDark();
  const financeLandingTheme = useFinanceLandingTheme();
  const isFinanceHostClient = useSyncExternalStore(
    noopSubscribe,
    getIsFinanceHostClient,
    getIsFinanceHostServer
  );

  const isFinanceSurface =
    isFinanceHostClient || (pathname?.startsWith("/finanzas") ?? false);
  const savedTheme = data.profile.settings.theme;
  const isSaasCustomer = Boolean(user && saasSession && !saasSession.isOwner);
  const metadataTheme =
    typeof user?.user_metadata?.colibri_theme === "string"
      ? (user.user_metadata.colibri_theme as typeof savedTheme)
      : undefined;

  if (!user && isFinanceSurface) {
    return getTheme(financeLandingTheme, prefersDark);
  }

  if (isSaasCustomer) {
    const isAllowedMono = (t?: string) =>
      t === "blanco" || t === "grafito" || t === "obsidiana" || t === "auto";
    const effectiveSaasPref = isAllowedMono(savedTheme)
      ? savedTheme
      : isAllowedMono(metadataTheme)
        ? metadataTheme
        : financeLandingTheme;
    return getTheme(effectiveSaasPref, prefersDark);
  }

  return getTheme(savedTheme, prefersDark);
}
