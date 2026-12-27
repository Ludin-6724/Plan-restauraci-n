"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { DataProvider } from "@/lib/data-context";
import { ThemeEffect } from "@/components/theme/ThemeEffect";
import { PwaRegistrar } from "@/components/pwa/PwaRegistrar";
import { UndoToastProvider } from "@/components/ui/UndoToast";
import { isFinanceHost } from "@/lib/pwa/host-manifest";
import {
  SaasSessionProvider,
  useSaasSession,
} from "@/features/finance-saas/context/SaasSessionContext";

const ForestBackground = dynamic(
  () =>
    import("@/components/forest/ForestBackground").then(
      (m) => m.ForestBackground
    ),
  { ssr: false }
);

const noopSubscribe = () => () => {};

function getIsLightweightHostClient(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.host.toLowerCase();
  return host.startsWith("colibri") || isFinanceHost(host);
}

function getIsLightweightHostServer(): boolean {
  return true; // Defer heavy 3D WebGL canvas until client confirms full Bosque host
}

function ProvidersCanvas({
  isLightweightRoute,
  children,
}: {
  isLightweightRoute: boolean;
  children: React.ReactNode;
}) {
  const { session } = useSaasSession();
  const hideForestBackground =
    isLightweightRoute || Boolean(session && !session.isOwner);

  return (
    <div className="app-shell">
      {!hideForestBackground && <ForestBackground />}
      <div className="app-ui">{children}</div>
    </div>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLightweightHost = useSyncExternalStore(
    noopSubscribe,
    getIsLightweightHostClient,
    getIsLightweightHostServer
  );
  const isColibriPath =
    pathname === "/colibri" || pathname?.startsWith("/colibri/");
  const isFinancePath =
    pathname === "/finanzas" || pathname?.startsWith("/finanzas/");
  const isLightweightRoute = isLightweightHost || isColibriPath || isFinancePath;

  return (
    <DataProvider>
      <PwaRegistrar />
      <UndoToastProvider>
        <SaasSessionProvider>
          <ThemeEffect />
          <ProvidersCanvas isLightweightRoute={isLightweightRoute}>
            {children}
          </ProvidersCanvas>
        </SaasSessionProvider>
      </UndoToastProvider>
    </DataProvider>
  );
}
