"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { DataProvider } from "@/lib/data-context";
import { ForestBackground } from "@/components/forest/ForestBackground";
import { ThemeEffect } from "@/components/theme/ThemeEffect";
import { PwaRegistrar } from "@/components/pwa/PwaRegistrar";
import { UndoToastProvider } from "@/components/ui/UndoToast";

const noopSubscribe = () => () => {};

function getIsColibriHostClient(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.hostname.toLowerCase().startsWith("colibri");
}

function getIsColibriHostServer(): boolean {
  return true; // Defer heavy 3D WebGL canvas until client confirms non-Colibrí host
}

export function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isColibriHost = useSyncExternalStore(
    noopSubscribe,
    getIsColibriHostClient,
    getIsColibriHostServer
  );
  const isColibriPath =
    pathname === "/colibri" || pathname?.startsWith("/colibri/");
  const isLightweightAgentRoute = isColibriHost || isColibriPath;

  return (
    <DataProvider>
      <ThemeEffect />
      <PwaRegistrar />
      <UndoToastProvider>
        <div className="app-shell">
          {!isLightweightAgentRoute && <ForestBackground />}
          <div className="app-ui">{children}</div>
        </div>
      </UndoToastProvider>
    </DataProvider>
  );
}
