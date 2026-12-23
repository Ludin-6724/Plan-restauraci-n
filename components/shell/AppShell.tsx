"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useData } from "@/lib/data-context";
import { Onboarding } from "@/components/onboarding/Onboarding";
import { AppNav } from "@/components/nav/AppNav";
import { ForestAudio } from "@/components/forest/ForestAudio";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { NotificationBell } from "@/features/notifications/components/NotificationBell";
import { AiAgentShellLauncher } from "@/features/ai-agent/components/ai-agent-shell-launcher";

function AuthErrorFromUrl({ onError }: { onError: (m: string) => void }) {
  const searchParams = useSearchParams();
  useEffect(() => {
    const err = searchParams.get("error");
    if (err === "forbidden") onError("No se pudo completar el acceso. Intenta de nuevo.");
    if (err === "auth") onError("No se pudo iniciar sesión. Intenta de nuevo.");
    if (err === "config") onError("La app aún no tiene autenticación configurada.");
  }, [searchParams, onError]);
  return null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { data, ready, user, cloudStatus, forceSync } = useData();
  const supabaseConfigured = isSupabaseConfigured();
  const [authError, setAuthError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const pathname = usePathname();
  // Bible study, reading library, and trading use wide layout; calendar uses full viewport width
  const fullWidth = pathname?.startsWith("/calendario") ?? false;
  const wide =
    (pathname?.startsWith("/palabra") ||
      pathname?.startsWith("/lecturas") ||
      pathname?.startsWith("/trading") ||
      pathname?.startsWith("/finanzas") ||
      pathname?.startsWith("/diario")) ??
    false;

  const handleRetrySync = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await forceSync();
    } finally {
      setRetrying(false);
    }
  };

  if (!ready) {
    return (
      <div
        className="min-h-screen flex items-center justify-center px-4 relative z-10"
        role="status"
        aria-live="polite"
        aria-label="Cargando tu espacio"
      >
        <Suspense fallback={null}>
          <AuthErrorFromUrl onError={setAuthError} />
        </Suspense>
        <div className="w-full max-w-md space-y-4">
          <div className="h-7 w-40 rounded-lg bg-surface-soft animate-pulse" />
          <div className="rounded-2xl border border-line bg-surface-1 p-5 space-y-3">
            <div className="h-4 w-2/3 rounded bg-surface-soft animate-pulse" />
            <div className="h-10 w-full rounded-xl bg-surface-soft animate-pulse" />
            <div className="h-10 w-full rounded-xl bg-surface-soft animate-pulse" />
            <div className="h-10 w-5/6 rounded-xl bg-surface-soft animate-pulse" />
          </div>
          <p className="text-center text-xs text-subtle">Preparando tu día…</p>
        </div>
      </div>
    );
  }

  if (supabaseConfigured && !user) {
    return (
      <>
        <Suspense fallback={null}>
          <AuthErrorFromUrl onError={setAuthError} />
        </Suspense>
        <LoginScreen errorHint={authError} />
      </>
    );
  }

  if (!data.profile.onboarding_done) {
    return <Onboarding />;
  }

  return (
    <>
      <AppNav />
      <AiAgentShellLauncher />
      <main className="main-pad relative">
        <div
          className={`content-center${
            fullWidth
              ? " content-center--full"
              : wide
                ? " content-center--wide"
                : ""
          }`}
        >
          <header className="app-topbar relative z-[45] flex items-center justify-between gap-2 mb-3">
            <div className="inline-flex items-center gap-1.5 text-xs text-subtle min-w-0">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                  cloudStatus === "saved"
                    ? "bg-success"
                    : cloudStatus === "syncing"
                      ? "bg-warning animate-pulse"
                      : cloudStatus === "error"
                        ? "bg-danger-text"
                        : "bg-subtle/60"
                }`}
              />
              <span className="truncate">
                {cloudStatus === "syncing" && "Guardando…"}
                {cloudStatus === "saved" && "Guardado"}
                {cloudStatus === "error" && "No se pudo guardar"}
                {cloudStatus === "offline" && "Sin conexión · guardado local"}
              </span>
              {cloudStatus === "error" && (
                <button
                  type="button"
                  onClick={handleRetrySync}
                  disabled={retrying}
                  className="ml-1 shrink-0 rounded-md border border-danger-line bg-danger-soft px-2 py-0.5 text-[11px] font-medium text-danger-text hover:brightness-105 disabled:opacity-50"
                >
                  {retrying ? "Reintentando…" : "Reintentar"}
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <ForestAudio />
              <NotificationBell scope="app" />
            </div>
          </header>
          <div className="relative z-10">{children}</div>
        </div>
      </main>
    </>
  );
}
