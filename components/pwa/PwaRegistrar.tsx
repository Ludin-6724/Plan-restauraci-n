"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Registers the appropriate scoped Service Worker automatically so Android Chrome
 * satisfies full WebAPK installability & Web Share Target criteria without waiting
 * for the user to manually enable Web Push first.
 *
 * - `/colibri*` registers `/colibri/sw.js` with scope `/colibri`.
 * - All other routes register `/sw.js` with scope `/`.
 */
export function PwaRegistrar() {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    const isColibriScope = pathname === "/colibri" || pathname?.startsWith("/colibri/");
    const swUrl = isColibriScope ? "/colibri/sw.js" : "/sw.js";
    const swScope = isColibriScope ? "/colibri" : "/";

    navigator.serviceWorker
      .register(swUrl, { scope: swScope })
      .catch(() => {
        // Ignore registration errors on non-secure dev hosts or restricted webviews
      });
  }, [pathname]);

  return null;
}
