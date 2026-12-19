"use client";

import { useEffect } from "react";
import {
  markAppInstalled,
  setDeferredInstallPrompt,
  type BeforeInstallPromptEvent,
} from "@/features/ai-agent/utils/pwa-install-store";

/**
 * Registers the root Service Worker (`/sw.js`, scope `/`) and captures `beforeinstallprompt`
 * plus `appinstalled` as early as possible on client boot so install banners can invoke
 * `deferredPrompt.prompt()` cleanly on user click without ever auto-triggering on load.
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
      markAppInstalled();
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
