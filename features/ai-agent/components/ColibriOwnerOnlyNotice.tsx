"use client";

import { useState } from "react";
import { ExternalLink, LogOut, RotateCcw } from "lucide-react";
import { signOut } from "@/lib/supabase/auth";
import { HummingbirdMascot } from "./hummingbird-mascot";

const FINANCE_APP_URL =
  (process.env.NEXT_PUBLIC_FINANCE_URL ?? "").trim().replace(/\/$/, "") ||
  "https://finanzas-colibri.vercel.app";

/**
 * Shown on the owner-only Colibrí chat host when the signed-in account is not the owner
 * (or the role check could not be confirmed). Points customers to Colibrí Finanzas.
 */
export function ColibriOwnerOnlyNotice({
  userEmail,
  roleCheckFailed,
  onRetry,
}: {
  userEmail: string | null;
  roleCheckFailed: boolean;
  onRetry: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState<"retry" | "signout" | null>(null);

  return (
    <main className="relative z-10 flex min-h-[100dvh] items-center justify-center bg-canvas px-5 text-ink">
      <div className="w-full max-w-sm space-y-5 text-center">
        <div className="flex justify-center">
          <HummingbirdMascot size={64} animated facing="right" />
        </div>
        <div className="space-y-2">
          <h1 className="text-lg font-semibold tracking-tight">
            {roleCheckFailed ? "No pudimos verificar tu acceso" : "Esta es la app personal de Colibrí"}
          </h1>
          <p className="text-sm text-muted leading-relaxed">
            {roleCheckFailed
              ? "Revisa tu conexión e inténtalo de nuevo."
              : "Colibrí chat es de uso exclusivo del propietario. Tu asistente Colibrí está dentro de Colibrí Finanzas."}
          </p>
          {userEmail && (
            <p className="text-[11px] text-subtle">Sesión iniciada como {userEmail}</p>
          )}
        </div>

        <div className="space-y-2">
          {roleCheckFailed ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={async () => {
                setBusy("retry");
                try {
                  await onRetry();
                } finally {
                  setBusy(null);
                }
              }}
              className="btn-primary inline-flex min-h-11 w-full items-center justify-center gap-2 text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>{busy === "retry" ? "Verificando…" : "Reintentar"}</span>
            </button>
          ) : (
            <a
              href={`${FINANCE_APP_URL}/colibri`}
              className="btn-primary inline-flex min-h-11 w-full items-center justify-center gap-2 text-sm font-semibold"
            >
              <ExternalLink size={15} aria-hidden="true" />
              <span>Ir a Colibrí Finanzas</span>
            </a>
          )}
          <button
            type="button"
            disabled={busy !== null}
            onClick={async () => {
              setBusy("signout");
              try {
                await signOut();
              } finally {
                window.location.replace("/");
              }
            }}
            className="btn-secondary inline-flex min-h-11 w-full items-center justify-center gap-2 text-sm font-medium cursor-pointer disabled:opacity-60"
          >
            <LogOut size={15} aria-hidden="true" />
            <span>{busy === "signout" ? "Cerrando sesión…" : "Usar otra cuenta"}</span>
          </button>
        </div>
      </div>
    </main>
  );
}
