"use client";

import {
  Suspense,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bird,
  HeartPulse,
  LogOut,
  Palette,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { useData } from "@/lib/data-context";
import { Onboarding } from "@/components/onboarding/Onboarding";
import { AppNav } from "@/components/nav/AppNav";
import { ForestAudio } from "@/components/forest/ForestAudio";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { ThemePickerCompact } from "@/components/theme/ThemePicker";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { signOut } from "@/lib/supabase/auth";
import { isFinanceHost } from "@/lib/pwa/host-manifest";
import { NotificationBell } from "@/features/notifications/components/NotificationBell";
import { AiAgentShellLauncher } from "@/features/ai-agent/components/ai-agent-shell-launcher";
import { ColibriFinanceLoginScreen } from "@/features/finance-saas/components/ColibriFinanceLoginScreen";
import { useSaasSession } from "@/features/finance-saas/context/SaasSessionContext";
import type { SaasSessionPayload } from "@/features/finance-saas/types";

const noopSubscribe = () => () => {};

function getIsFinanceHostClient(): boolean {
  if (typeof window === "undefined") return false;
  return isFinanceHost(window.location.host);
}

function getIsFinanceHostServer(): boolean {
  return false;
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

function ColibriSaasShell({
  session,
  onOpenPaymentModal,
  children,
}: {
  session: SaasSessionPayload;
  onOpenPaymentModal: () => void;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);

  const isFinanceRoute = pathname === "/finanzas" || pathname?.startsWith("/finanzas/");

  useEffect(() => {
    if (!isFinanceRoute) {
      router.replace("/finanzas");
    }
  }, [isFinanceRoute, router]);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setThemeMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [themeMenuOpen]);

  const access = session.access;
  const quota = session.quota;

  const statusPill = (() => {
    if (!access) {
      return {
        label: "Prueba",
        tone: "border-line bg-surface-soft text-muted",
      };
    }
    if (access.effectiveTier === "paid") {
      return {
        label: `Fundador · ${access.daysRemaining}d`,
        tone: "border-success-line bg-success-soft text-success",
      };
    }
    if (access.effectiveTier === "provisional") {
      return {
        label: `Revisión · ${access.hoursRemaining}h`,
        tone: "border-warning-line bg-warning-soft text-warning",
      };
    }
    if (access.effectiveTier === "trial") {
      return {
        label: `Prueba · ${access.daysRemaining}d`,
        tone: "border-primary/40 bg-primary/12 text-primary-bright",
      };
    }
    return {
      label: "Plan vencido",
      tone: "border-danger-line bg-danger-soft text-danger-text",
    };
  })();

  const quotaTitle = quota
    ? `Colibrí IA este mes: ${quota.chatUsed}/${quota.chatLimit} chats · ${quota.ocrUsed}/${quota.ocrLimit} OCR`
    : "Ver estado de suscripción y cuotas";

  const handleOpenColibri = () => {
    window.dispatchEvent(new CustomEvent("bosque:open-colibri"));
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[90] focus:rounded-xl focus:border focus:border-primary focus:bg-surface-raised focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-ink focus:shadow-lg"
      >
        Saltar al contenido principal
      </a>

      <header className="sticky top-0 z-40 border-b border-line bg-surface-raised/92 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-3.5 sm:px-6 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary/14 text-primary-bright">
              <Bird size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <span className="block text-sm font-semibold tracking-tight text-ink truncate">
                Colibrí Finanzas
              </span>
              {quota && (
                <span className="hidden sm:block text-[10px] text-subtle tabular-nums truncate">
                  IA mes: {quota.chatUsed}/{quota.chatLimit} chats · {quota.ocrUsed}/{quota.ocrLimit} OCR
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenPaymentModal}
              title={quotaTitle}
              className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold tabular-nums transition hover:brightness-105 cursor-pointer ${statusPill.tone}`}
            >
              <span>{statusPill.label}</span>
            </button>

            {access?.effectiveTier !== "paid" && (
              <button
                type="button"
                onClick={onOpenPaymentModal}
                className="btn-primary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <Sparkles size={13} aria-hidden="true" />
                <span className="hidden sm:inline">Activar plan</span>
                <span className="sm:hidden">Activar</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleOpenColibri}
              aria-label="Abrir asistente Colibrí"
              title="Dictar o preguntar a Colibrí (⌘K)"
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-primary/45 bg-primary/12 px-2.5 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
            >
              <Bird size={14} aria-hidden="true" />
              <span className="hidden sm:inline">Colibrí</span>
            </button>

            <div className="relative" ref={themeMenuRef}>
              <button
                type="button"
                onClick={() => setThemeMenuOpen((prev) => !prev)}
                aria-expanded={themeMenuOpen}
                aria-haspopup="dialog"
                aria-label="Cambiar tema visual"
                title="Cambiar tema visual"
                className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-xl border border-line bg-surface-soft text-muted hover:border-primary/50 hover:text-ink transition cursor-pointer"
              >
                <Palette size={15} aria-hidden="true" />
              </button>
              {themeMenuOpen && (
                <div
                  role="dialog"
                  aria-label="Selector de tema"
                  className="absolute right-0 top-full mt-2 z-50 w-64 rounded-2xl border border-line bg-surface-raised p-3 shadow-2xl space-y-2"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
                    Apariencia
                  </p>
                  <ThemePickerCompact
                    minimalistOnly
                    onPicked={() => setThemeMenuOpen(false)}
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-xl border border-line bg-surface-soft text-muted hover:border-danger-line hover:text-danger-text transition disabled:opacity-50 cursor-pointer"
            >
              <LogOut size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <AiAgentShellLauncher />

      <main
        id="main-content"
        className="relative z-10 mx-auto w-full max-w-6xl px-3.5 sm:px-6 pt-4 pb-12"
      >
        {isFinanceRoute ? (
          children
        ) : (
          <div
            className="min-h-[60vh] flex flex-col items-center justify-center gap-2 text-xs text-subtle"
            role="status"
            aria-live="polite"
          >
            <Bird size={24} className="text-primary-bright animate-pulse" aria-hidden="true" />
            <span>Abriendo Colibrí Finanzas…</span>
          </div>
        )}
      </main>
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { data, ready, user, cloudStatus, forceSync } = useData();
  const {
    session: saasSession,
    loading: saasLoading,
    refreshSession,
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
    getIsFinanceHostServer
  );
  const isFinanceSurface =
    isFinanceHostClient || (pathname?.startsWith("/finanzas") ?? false);

  const panicActive = pathname?.startsWith("/panico") ?? false;
  // Bible study, reading library, and trading use wide layout; calendar uses full viewport width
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
          <p className="text-center text-xs text-subtle">
            {isFinanceSurface ? "Cargando Colibrí Finanzas…" : "Preparando tu día…"}
          </p>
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
        <div className="w-full max-w-sm rounded-2xl border border-line bg-surface-raised p-6 text-center space-y-4 shadow-xl">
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
              <RefreshCw size={14} className={retryingSaas ? "animate-spin" : ""} aria-hidden="true" />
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

  // Authenticated non-owner customer -> dedicated Colibrí Finanzas SaaS shell (never mounts Bosque)
  if (supabaseConfigured && user && saasSession && !saasSession.isOwner) {
    return (
      <ColibriSaasShell
        session={saasSession}
        onOpenPaymentModal={openPaymentModal}
      >
        {children}
      </ColibriSaasShell>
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
          <div className="relative z-10">{children}</div>
        </div>
      </main>
    </>
  );
}
