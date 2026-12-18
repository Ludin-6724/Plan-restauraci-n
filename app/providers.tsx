"use client";

import { usePathname } from "next/navigation";
import { DataProvider } from "@/lib/data-context";
import { ForestBackground } from "@/components/forest/ForestBackground";
import { ThemeEffect } from "@/components/theme/ThemeEffect";
import { PwaRegistrar } from "@/components/pwa/PwaRegistrar";

export function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Isolate `/colibri` from the heavy 3D WebGL canvas for instant mobile cold-start
  const isLightweightAgentRoute =
    pathname === "/colibri" || pathname?.startsWith("/colibri/");

  return (
    <DataProvider>
      <ThemeEffect />
      <PwaRegistrar />
      <div className="app-shell">
        {!isLightweightAgentRoute && <ForestBackground />}
        <div className="app-ui">{children}</div>
      </div>
    </DataProvider>
  );
}
