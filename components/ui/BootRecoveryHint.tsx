"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { performCleanAppReload } from "@/lib/boot-resilience";

const DEFAULT_WATCHDOG_MS = 8_000;

/**
 * Silent 8-second boot watchdog mounted only while a boot skeleton is visible.
 * Renders nothing on normal fast loads; if boot stalls beyond `delayMs`, displays
 * calm retry & clean-reload recovery buttons without wiping user data or logging out.
 */
export function BootRecoveryHint({
  delayMs = DEFAULT_WATCHDOG_MS,
  onRetry,
}: {
  delayMs?: number;
  onRetry?: () => Promise<void> | void;
}) {
  const [stalled, setStalled] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setStalled(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs]);

  if (!stalled) return null;

  const handleRetry = async () => {
    if (!onRetry || retrying) return;
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };

  const handleCleanReload = async () => {
    if (reloading) return;
    setReloading(true);
    await performCleanAppReload();
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto mt-4 w-full max-w-sm rounded-2xl border border-line bg-surface-raised p-4 text-center space-y-3 shadow-sm"
    >
      <p className="text-xs font-semibold text-ink">
        Está tardando más de lo normal en conectar
      </p>
      <p className="text-[11px] text-muted leading-relaxed">
        Puedes reintentar o hacer una recarga limpia sin perder tus datos ni cerrar sesión.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {onRetry && (
          <button
            type="button"
            onClick={() => void handleRetry()}
            disabled={retrying || reloading}
            className="btn-secondary min-h-10 !py-1.5 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              size={13}
              className={retrying ? "animate-spin" : ""}
              aria-hidden="true"
            />
            <span>{retrying ? "Reintentando…" : "Reintentar"}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => void handleCleanReload()}
          disabled={reloading}
          className="btn-primary min-h-10 !py-1.5 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw
            size={13}
            className={reloading ? "animate-spin" : ""}
            aria-hidden="true"
          />
          <span>{reloading ? "Recargando…" : "Recarga limpia"}</span>
        </button>
      </div>
    </div>
  );
}
