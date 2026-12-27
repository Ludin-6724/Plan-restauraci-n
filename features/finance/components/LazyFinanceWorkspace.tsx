"use client";

import dynamic from "next/dynamic";

function FinanceWorkspaceSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Cargando Colibrí Finanzas"
      className="space-y-4 pb-6"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="h-9 w-40 rounded-xl bg-surface-soft animate-pulse" />
        <div className="h-9 w-24 rounded-xl bg-surface-soft animate-pulse" />
      </div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="h-28 rounded-2xl border border-line bg-surface-raised p-4 space-y-2">
          <div className="h-3 w-24 rounded bg-surface-soft animate-pulse" />
          <div className="h-8 w-36 rounded-lg bg-surface-soft animate-pulse" />
        </div>
        <div className="h-28 rounded-2xl border border-line bg-surface-raised p-4 space-y-2">
          <div className="h-3 w-28 rounded bg-surface-soft animate-pulse" />
          <div className="h-8 w-32 rounded-lg bg-surface-soft animate-pulse" />
        </div>
      </div>
      <div className="h-52 rounded-2xl border border-line bg-surface-raised animate-pulse" />
    </div>
  );
}

const FinanceWorkspaceDynamic = dynamic(
  () => import("./FinanceWorkspace").then((m) => m.FinanceWorkspace),
  {
    ssr: false,
    loading: () => <FinanceWorkspaceSkeleton />,
  }
);

export function LazyFinanceWorkspace() {
  return <FinanceWorkspaceDynamic />;
}
