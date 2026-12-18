"use client";

import { useEffect } from "react";
import {
  setDeferredInstallPrompt,
  type BeforeInstallPromptEvent,
} from "@/features/ai-agent/utils/pwa-install-store";

/**
 * Registers the single root Service Worker (`/sw.js`, scope `/`) across the entire origin
 * (avoiding nested SW scope conflicts on Android Chrome) and captures `beforeinstallprompt`
 * globally on initial page load so Menú, Ajustes, and `/colibri` can invoke native WebAPK
 * installation without losing the browser event.
 */
export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch(() => {
          // Ignore registration errors on non-secure dev hosts or restricted webviews
        });
    }

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredInstallPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  return null;
}
