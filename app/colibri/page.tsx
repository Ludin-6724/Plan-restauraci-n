import { Suspense } from "react";
import { ColibriStandaloneView } from "@/features/ai-agent/components/colibri-standalone-view";

export default function ColibriPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-[100dvh] items-center justify-center text-xs text-muted">
          Despertando a Colibrí…
        </div>
      }
    >
      <ColibriStandaloneView />
    </Suspense>
  );
}
