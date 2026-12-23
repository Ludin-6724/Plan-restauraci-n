import { Suspense } from "react";
import { FinanceWorkspace } from "@/features/finance/components/FinanceWorkspace";

export default function FinanzasPage() {
  return (
    <Suspense
      fallback={
        <div className="glass-card p-8 text-center text-sm text-muted">
          Cargando finanzas personales…
        </div>
      }
    >
      <FinanceWorkspace />
    </Suspense>
  );
}
