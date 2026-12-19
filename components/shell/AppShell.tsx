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
  const { data, ready, user, cloudStatus } = useData();
  const supabaseConfigured = isSupabaseConfigured();
  const [authError, setAuthError] = useState<string | null>(null);
  const pathname = usePathname();
  // Estudio bíblico y trading usan ancho amplio; calendario usa toda la pantalla disponible
  const fullWidth = pathname?.startsWith("/calendario") ?? false;
  const wide = (pathname?.startsWith("/palabra") || pathname?.startsWith("/trading")) ?? false;

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted relative z-10">
        <Suspense fallback={null}>
          <AuthErrorFromUrl onError={setAuthError} />
        </Suspense>
        Cargando el bosque…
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
            <span className="inline-flex items-center gap-1.5 text-[11px] text-subtle min-w-0 truncate">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                  cloudStatus === "saved"
                    ? "bg-emerald-500"
                    : cloudStatus === "syncing"
                      ? "bg-amber-400 animate-pulse"
                      : cloudStatus === "error"
                        ? "bg-rose-500"
                        : "bg-subtle/60"
                }`}
              />
              <span className="truncate">
                {cloudStatus === "syncing" && "Sincronizando…"}
                {cloudStatus === "saved" && "En la nube"}
                {cloudStatus === "error" && "Error de nube"}
                {cloudStatus === "offline" && "Local"}
              </span>
            </span>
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
