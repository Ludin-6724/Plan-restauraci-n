"use client";

import { useSyncExternalStore } from "react";
import { useData } from "@/lib/data-context";
import { getTheme, type ThemeDef } from "@/lib/themes";

const QUERY = "(prefers-color-scheme: dark)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia?.(QUERY);
  mq?.addEventListener("change", onChange);
  return () => mq?.removeEventListener("change", onChange);
}

const getClient = () => window.matchMedia?.(QUERY).matches ?? false;
const getServer = () => false;

/** OS dark-mode preference, live (used by the "auto" theme). */
export function usePrefersDark(): boolean {
  return useSyncExternalStore(subscribe, getClient, getServer);
}

/** The concrete theme in effect, with "auto" resolved against the OS preference. */
export function useResolvedTheme(): ThemeDef {
  const { data } = useData();
  const prefersDark = usePrefersDark();
  return getTheme(data.profile.settings.theme, prefersDark);
}
