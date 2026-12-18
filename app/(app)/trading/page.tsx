"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { OptionsTradingWorkspace } from "@/features/options-trading/components/OptionsTradingWorkspace";

function TradingRouteContent() {
  const params = useSearchParams();
  const initialTab = params.get("audit")
    ? "journal"
    : params.get("trade")
      ? "active"
      : "analyzer";

  return <OptionsTradingWorkspace initialTab={initialTab} />;
}

export default function TradingPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-subtle">Cargando analizador…</div>}>
      <TradingRouteContent />
    </Suspense>
  );
}
