"use client";

import { PwaRegistrar } from "@/components/pwa/PwaRegistrar";

/**
 * Lightweight root provider used for unauthenticated visits on Colibrí Finanzas hosts.
 * Keeps Bosque's DataProvider, ForestBackground, and SaasSessionProvider completely
 * out of the guest landing page bundle while still registering the PWA service worker.
 */
export function GuestFinanceProviders({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <PwaRegistrar />
      <div className="app-shell">
        <div className="app-ui">{children}</div>
      </div>
    </>
  );
}
