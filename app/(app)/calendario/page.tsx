import { Suspense } from "react";
import { CalendarWorkspace } from "@/features/calendar/components/CalendarWorkspace";

export default function CalendarioPage() {
  return (
    <Suspense
      fallback={
        <div className="glass-card p-8 text-center text-sm text-muted">
          Cargando calendario...
        </div>
      }
    >
      <CalendarWorkspace />
    </Suspense>
  );
}
