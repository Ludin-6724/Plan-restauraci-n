"use client";

import dynamic from "next/dynamic";
import {
  Suspense,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { HeartPulse, RefreshCw } from "lucide-react";
import { useCloudStatus, useData } from "@/lib/data-context";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { signOut } from "@/lib/supabase/auth";
import { isFinanceHost } from "@/lib/pwa/host-manifest";
import { shouldRenderColibriSaasShell } from "@/lib/pwa/app-surface";
import { useSaasSession } from "@/features/finance-saas/context/SaasSessionContext";
import { BootRecoveryHint } from "@/components/ui/BootRecoveryHint";

const AppNav = dynamic(
  () => import("@/components/nav/AppNav").then((m) => m.AppNav),
  { ssr: false }
);

const ColibriSaasShell = dynamic(
  () =>
    import("@/features/finance-saas/components/ColibriSaasShell").then(
      (m) => m.ColibriSaasShell
    ),
  { ssr: true }
);

const ColibriFinanceLoginScreen = dynamic(
  () =>
    import("@/features/finance-saas/components/ColibriFinanceLoginScreen").then(
      (m) => m.ColibriFinanceLoginScreen
    ),
  { ssr: true }
);

const LoginScreen = dynamic(
  () => import("@/components/auth/LoginScreen").then((m) => m.LoginScreen),
  { ssr: false }
);

const Onboarding = dynamic(
  () => import("@/components/onboarding/Onboarding").then((m) => m.Onboarding),
  { ssr: false }
);

const ForestAudio = dynamic(
  () => import("@/components/forest/ForestAudio").then((m) => m.ForestAudio),
  { ssr: false }
);

const NotificationBell = dynamic(
  () =>
    import("@/features/notifications/components/NotificationBell").then(
      (m) => m.NotificationBell
    ),
  { ssr: false }
);

const PushOnboardingBanner = dynamic(
  () =>
    import("@/features/notifications/components/PushOnboardingBanner").then(
      (m) => m.PushOnboardingBanner
    ),
  { ssr: false }
);

const InstallFinanceAppButton = dynamic(
  () =>
    import("@/features/finance-saas/components/InstallFinanceAppButton").then(
      (m) => m.InstallFinanceAppButton
    ),
  { ssr: false }
);

const AiAgentShellLauncher = dynamic(
  () =>
    import("@/features/ai-agent/components/ai-agent-shell-launcher").then(
      (m) => m.AiAgentShellLauncher
    ),
  { ssr: false }
);

const noopSubscribe = () => () => {};

function getIsFinanceHostClient(): boolean {
  if (typeof window === "undefined") return false;
  return isFinanceHost(window.location.host);
}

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

function ColibriBootSkeleton({
  onRetry,
}: {
  onRetry?: () => Promise<void> | void;
}) {
  return (
    <div
      className="min-h-[100dvh] bg-canvas text-ink relative z-10"
      role="status"
      aria-live="polite"
      aria-label="Cargando Colibrí Finanzas"
    >
      <div className="border-b border-line px-4 sm:px-6 h-13 flex items-center justify-between max-w-6xl mx-auto">
        <div className="h-5 w-32 rounded-lg bg-surface-soft animate-pulse" />
        <div className="flex items-center gap-2">
          <div className="h-8 w-20 rounded-full bg-surface-soft animate-pulse" />
          <div className="h-9 w-9 rounded-full bg-surface-soft animate-pulse" />
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="h-28 rounded-2xl border border-line bg-surface-1 p-4 space-y-2.5">
            <div className="h-3 w-28 rounded bg-surface-soft animate-pulse" />
            <div className="h-8 w-40 rounded-lg bg-surface-soft animate-pulse" />
            <div className="h-3 w-36 rounded bg-surface-soft animate-pulse" />
          </div>
          <div className="h-28 rounded-2xl border border-line bg-surface-1 p-4 space-y-2.5">
            <div className="h-3 w-32 rounded bg-surface-soft animate-pulse" />
            <div className="h-8 w-36 rounded-lg bg-surface-soft animate-pulse" />
            <div className="h-3 w-44 rounded bg-surface-soft animate-pulse" />
          </div>
        </div>
        <div className="h-44 rounded-2xl border border-line bg-surface-1 animate-pulse" />
        <p className="text-center text-xs text-subtle">Cargando Colibrí Finanzas…</p>
        <BootRecoveryHint onRetry={onRetry} />
      </div>
    </div>
  );
}

function CloudStatusIndicator({
  retrying,
  onRetrySync,
}: {
  retrying: boolean;
  onRetrySync: () => void;
}) {
  const cloudStatus = useCloudStatus();
  return (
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
          onClick={onRetrySync}
          disabled={retrying}
          className="ml-1 shrink-0 rounded-md border border-danger-line bg-danger-soft px-2 py-0.5 text-[11px] font-medium text-danger-text hover:brightness-105 disabled:opacity-50"
        >
          {retrying ? "Reintentando…" : "Reintentar"}
        </button>
      )}
    </div>
  );
}

export function AppShell({
  initialIsFinanceHost = false,
  children,
}: {
  initialIsFinanceHost?: boolean;
  children: React.ReactNode;
}) {
  const { data, ready, user, forceSync } = useData();
  const {
    session: saasSession,
    loading: saasLoading,
    refreshSession,
    openPlanModal,
    openPaymentModal,
  } = useSaasSession();
  const supabaseConfigured = isSupabaseConfigured();
  const [authError, setAuthError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [retryingSaas, setRetryingSaas] = useState(false);
  const pathname = usePathname();
  const isFinanceHostClient = useSyncExternalStore(
    noopSubscribe,
    getIsFinanceHostClient,
    () => initialIsFinanceHost
  );
  const isDedicatedFinanceHost = initialIsFinanceHost || isFinanceHostClient;
  const isFinanceSurface =
    isDedicatedFinanceHost || (pathname?.startsWith("/finanzas") ?? false);

  const panicActive = pathname?.startsWith("/panico") ?? false;
  const fullWidth = pathname?.startsWith("/calendario") ?? false;
  const wide =
    (pathname?.startsWith("/palabra") ||
      pathname?.startsWith("/lecturas") ||
      pathname?.startsWith("/trading") ||
      pathname?.startsWith("/finanzas") ||
      pathname?.startsWith("/diario") ||
      pathname?.startsWith("/ejercicio")) ??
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

  const handleRetrySaas = async () => {
    if (retryingSaas) return;
    setRetryingSaas(true);
    try {
      await refreshSession();
    } finally {
      setRetryingSaas(false);
    }
  };

  if (!ready || (supabaseConfigured && user && saasLoading)) {
    return (
      <>
        <Suspense fallback={null}>
          <AuthErrorFromUrl onError={setAuthError} />
        </Suspense>
        {isFinanceSurface ? (
          <ColibriBootSkeleton onRetry={user ? handleRetrySaas : undefined} />
        ) : (
          <div
            className="min-h-screen flex items-center justify-center px-4 relative z-10"
            role="status"
            aria-live="polite"
            aria-label="Cargando tu espacio"
          >
            <div className="w-full max-w-md space-y-4">
              <div className="h-7 w-40 rounded-lg bg-surface-soft animate-pulse" />
              <div className="rounded-2xl border border-line bg-surface-1 p-5 space-y-3">
                <div className="h-4 w-2/3 rounded bg-surface-soft animate-pulse" />
                <div className="h-10 w-full rounded-xl bg-surface-soft animate-pulse" />
                <div className="h-10 w-full rounded-xl bg-surface-soft animate-pulse" />
                <div className="h-10 w-5/6 rounded-xl bg-surface-soft animate-pulse" />
              </div>
              <p className="text-center text-xs text-subtle">Preparando tu día…</p>
              <BootRecoveryHint onRetry={user ? handleRetrySaas : undefined} />
            </div>
          </div>
        )}
      </>
    );
  }

  if (supabaseConfigured && !user) {
    return (
      <>
        <Suspense fallback={null}>
          <AuthErrorFromUrl onError={setAuthError} />
        </Suspense>
        {isFinanceSurface ? (
          <ColibriFinanceLoginScreen errorHint={authError} />
        ) : (
          <LoginScreen errorHint={authError} />
        )}
      </>
    );
  }

  // Fail-closed UI boundary: if authenticated with Supabase and server role check did not resolve,
  // do not fall back to the full Bosque workspace until the role is verified.
  if (supabaseConfigured && user && !saasSession) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 relative z-10">
        <div
          role="alert"
          className="w-full max-w-sm rounded-2xl border border-line bg-surface-raised p-6 text-center space-y-4 shadow-xl"
        >
          <p className="text-sm font-semibold text-ink">
            No se pudo verificar tu sesión
          </p>
          <p className="text-xs text-muted leading-relaxed">
            Revisa tu conexión a internet e intenta de nuevo para cargar tu espacio de trabajo.
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void handleRetrySaas()}
              disabled={retryingSaas}
              className="btn-primary min-h-11 !py-2 !px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw
                size={14}
                className={retryingSaas ? "animate-spin" : ""}
                aria-hidden="true"
              />
              <span>{retryingSaas ? "Verificando…" : "Reintentar"}</span>
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="btn-secondary min-h-11 !py-2 !px-4 text-xs cursor-pointer"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Authenticated non-owner customer OR any session on the dedicated Colibrí Finanzas host
  // -> dedicated Colibrí Finanzas SaaS shell (never mounts Bosque or Bosque <Onboarding />)
  if (
    supabaseConfigured &&
    user &&
    saasSession &&
    shouldRenderColibriSaasShell({
      isOwner: saasSession.isOwner,
      isDedicatedFinanceHost,
    })
  ) {
    return (
      <Suspense fallback={<ColibriBootSkeleton />}>
        <ColibriSaasShell
          session={saasSession}
          onOpenPlanModal={openPlanModal}
          onOpenPaymentModal={openPaymentModal}
        >
          {children}
        </ColibriSaasShell>
      </Suspense>
    );
  }

  if (!data.profile.onboarding_done) {
    return <Onboarding />;
  }

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[90] focus:rounded-xl focus:border focus:border-primary focus:bg-surface-raised focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-ink focus:shadow-lg"
      >
        Saltar al contenido principal
      </a>
      <AppNav />
      <AiAgentShellLauncher />
      <main id="main-content" className="main-pad relative">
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
            <CloudStatusIndicator
              retrying={retrying}
              onRetrySync={handleRetrySync}
            />
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <Link
                href="/panico"
                aria-label="Protocolo de pánico"
                className={`lg:hidden inline-flex min-h-11 items-center gap-1 rounded-full border px-3 text-[11px] font-semibold transition active:scale-95 ${
                  panicActive
                    ? "bg-danger-solid border-danger-line text-on-solid"
                    : "bg-danger-soft border-danger-line text-danger-text hover:bg-danger-solid hover:text-on-solid"
                }`}
              >
                <HeartPulse size={14} className="shrink-0" aria-hidden="true" />
                <span>Pánico</span>
              </Link>
              <ForestAudio />
              <NotificationBell scope="app" />
            </div>
          </header>
          <div className="lg:hidden mb-3 -mx-3.5 sm:-mx-6 overflow-hidden">
            <InstallFinanceAppButton variant="banner" />
          </div>
          {user && (
            <PushOnboardingBanner
              variant="bosque"
              suppressWhenInstallBannerActive
            />
          )}
          <div className="relative z-10">{children}</div>
        </div>
      </main>
    </>
  );
}
