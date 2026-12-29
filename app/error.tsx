"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  attemptChunkErrorReload,
  isChunkLoadLikeError,
  performCleanAppReload,
} from "@/lib/boot-resilience";

export default function AppError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    if (isChunkLoadLikeError(error)) {
      attemptChunkErrorReload();
    }
  }, [error]);

  const handleCleanReload = async () => {
    if (reloading) return;
    setReloading(true);
    await performCleanAppReload();
  };

  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-canvas px-4 text-ink">
      <div
        role="alert"
        className="w-full max-w-sm rounded-2xl border border-line bg-surface-raised p-6 text-center space-y-4 shadow-xl"
      >
        <p className="text-sm font-semibold text-ink">
          Algo salió mal al cargar esta vista
        </p>
        <p className="text-xs text-muted leading-relaxed">
          Si acabamos de actualizar la aplicación o hubo un corte de conexión, reintentar o
          hacer una recarga limpia suele resolverlo al instante.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => retry()}
            disabled={reloading}
            className="btn-secondary min-h-11 !py-2 !px-4 text-xs cursor-pointer disabled:opacity-50"
          >
            Reintentar
          </button>
          <button
            type="button"
            onClick={() => void handleCleanReload()}
            disabled={reloading}
            className="btn-primary min-h-11 !py-2 !px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              size={14}
              className={reloading ? "animate-spin" : ""}
              aria-hidden="true"
            />
            <span>{reloading ? "Recargando…" : "Recarga limpia"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
