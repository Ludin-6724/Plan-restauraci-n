"use client";

import { useEffect } from "react";
import {
  attemptChunkErrorReload,
  isChunkLoadLikeError,
} from "@/lib/boot-resilience";
import {
  markAppInstalled,
  setDeferredInstallPrompt,
  type BeforeInstallPromptEvent,
} from "@/features/ai-agent/utils/pwa-install-store";

/**
 * Registers the root Service Worker (`/sw.js`, scope `/`) AFTER initial page load so SW
 * installation/updates never contend with hydration or `Cmd+Shift+R` chunk fetches, captures
 * `beforeinstallprompt` / `appinstalled` early, and provides 1-shot guarded recovery when
 * stale Turbopack chunks fail right after a deploy.
 */
export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    let cancelDeferredRegister: (() => void) | null = null;

    if ("serviceWorker" in navigator) {
      const registerSw = () => {
        navigator.serviceWorker
          .register("/sw.js", { scope: "/", updateViaCache: "none" })
          .catch(() => {
            // Ignore registration errors on non-secure dev hosts or restricted webviews
          });
      };

      if (document.readyState === "complete") {
        const timerId = window.setTimeout(registerSw, 250);
        cancelDeferredRegister = () => window.clearTimeout(timerId);
      } else {
        const onLoad = () => registerSw();
        window.addEventListener("load", onLoad, { once: true });
        cancelDeferredRegister = () => window.removeEventListener("load", onLoad);
      }
    }

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      markAppInstalled();
    };

    const onWindowError = (e: ErrorEvent) => {
      if (isChunkLoadLikeError(e.error ?? e.message)) {
        attemptChunkErrorReload();
      }
    };

    const onUnhandledRejection = (e: PromiseRejectionEvent) => {
      if (isChunkLoadLikeError(e.reason)) {
        attemptChunkErrorReload();
      }
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    window.addEventListener("error", onWindowError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);
    return () => {
      cancelDeferredRegister?.();
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      window.removeEventListener("error", onWindowError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, []);

  return null;
}
