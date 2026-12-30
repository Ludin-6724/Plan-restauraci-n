"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Brain, Download, Gauge, Mic, RotateCcw, Search, Smartphone, Wallet, X } from "lucide-react";
import { useCloudStatus, useData } from "@/lib/data-context";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isColibriHost, isFinanceHost } from "@/lib/pwa/host-manifest";
import { useSaasSession } from "@/features/finance-saas/context/SaasSessionContext";
import type { AiRequestUsageMeta } from "../types/envelope";
import {
  BosqueAiAssistant,
  type BosqueAiAssistantHandle,
} from "./bosque-ai-assistant";
import { ColibriSpendPill } from "./colibri-spend-pill";
import { HummingbirdMascot } from "./hummingbird-mascot";
import { consumeSharedColibriPayload } from "../utils/share-payload";
import { compressImageForVision } from "../utils/image-compressor";
import { MAX_COMPRESSED_IMAGE_BYTES } from "@/components/media/camera-capture-utils";
import { useFinanceInstallGuidance } from "@/features/finance-saas/components/InstallFinanceAppButton";
import { InstallFinanceAppModal } from "@/features/finance-saas/components/InstallFinanceAppModal";
import { isIosGuidanceMode } from "@/lib/pwa/install-platform";
import { useMobileKeyboardViewport } from "../hooks/use-mobile-keyboard-viewport";
import { BootRecoveryHint } from "@/components/ui/BootRecoveryHint";

const LoginScreen = dynamic(
  () => import("@/components/auth/LoginScreen").then((m) => m.LoginScreen),
  { ssr: false }
);

const ColibriChatLoginScreen = dynamic(
  () => import("./ColibriChatLoginScreen").then((m) => m.ColibriChatLoginScreen),
  { ssr: false }
);

const ColibriOwnerOnlyNotice = dynamic(
  () => import("./ColibriOwnerOnlyNotice").then((m) => m.ColibriOwnerOnlyNotice),
  { ssr: false }
);

const ColibriFinanceLoginScreen = dynamic(
  () =>
    import("@/features/finance-saas/components/ColibriFinanceLoginScreen").then(
      (m) => m.ColibriFinanceLoginScreen
    ),
  { ssr: false }
);

/**
 * Isolated full-screen (100dvh) Colibrí PWA view (`colibri-bosque.vercel.app/` or `/colibri`).
 * - Lightweight: skips 3D WebGL `<ForestBackground />`, `AppNav`, and `ForestAudio`.
 * - Respects Android Chrome's user-gesture requirement: captures `beforeinstallprompt` early
 *   and ONLY invokes `deferredPrompt.prompt()` when the user taps "Instalar Colibrí".
 * - Shows a concise manual install guide when `?install=1` is present without `beforeinstallprompt`
 *   (e.g., Chrome Custom Tab), and auto-hides on `appinstalled` or `standalone` display mode.
 */
export function ColibriStandaloneView() {
  const { ready, user, refreshFromCloud } = useData();
  const cloudStatus = useCloudStatus();
  const {
    session: saasSession,
    loading: saasLoading,
    openPlanModal,
    refreshSession: refreshSaasSession,
  } = useSaasSession();
  const isSaasCustomer = Boolean(saasSession && !saasSession.isOwner);
  const isFinanceHostClient = useSyncExternalStore(
    () => () => {},
    () => (typeof window !== "undefined" ? isFinanceHost(window.location.host) : false),
    () => false
  );
  const isColibriChatHostClient = useSyncExternalStore(
    () => () => {},
    () =>
      typeof window !== "undefined"
        ? isColibriHost(window.location.host) && !isFinanceHost(window.location.host)
        : false,
    () => false
  );
  const supabaseConfigured = isSupabaseConfigured();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const rootRef = useRef<HTMLDivElement | null>(null);
  const assistantApiRef = useRef<BosqueAiAssistantHandle | null>(null);
  const voiceColdStartRef = useRef(searchParams.get("voice") === "1");

  const isChatRendered = Boolean(
    ready &&
      !(supabaseConfigured && user && saasLoading) &&
      !(supabaseConfigured && !user) &&
      !(supabaseConfigured && isColibriChatHostClient && !saasSession?.isOwner)
  );

  useMobileKeyboardViewport({
    ref: rootRef,
    active: isChatRendered,
    variant: "fullscreen",
  });

  const {
    mode: installMode,
    identity: installIdentity,
    canPromptNative,
    isInstalled,
    isStandalone,
    triggerNativeInstallPrompt,
  } = useFinanceInstallGuidance();
  const isIosBrowser = isIosGuidanceMode(installMode);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  const [autoListenToken] = useState(() =>
    searchParams.get("voice") === "1" ? 1 : 0
  );
  const [autoCameraToken] = useState(() =>
    searchParams.get("camera") === "1" ? 1 : 0
  );
  const [installRequested] = useState(
    () => searchParams.get("install") === "1"
  );
  const confirmMinCardParam = searchParams.get("confirmMinCard");
  const [handledConfirmMinCardId, setHandledConfirmMinCardId] = useState<string | null>(null);
  const activeConfirmMinCardId =
    confirmMinCardParam && confirmMinCardParam !== handledConfirmMinCardId
      ? confirmMinCardParam
      : null;
  const [dismissedInstallBanner, setDismissedInstallBanner] = useState(false);
  const [showTapToSpeakCta, setShowTapToSpeakCta] = useState(false);
  const [hasMessages, setHasMessages] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const confirmResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [sessionSpend, setSessionSpend] = useState({ usd: 0, reqs: 0, tokens: 0 });
  const [lastUsage, setLastUsage] = useState<AiRequestUsageMeta | null>(null);

  const [authErrorHint] = useState<string | null>(() => {
    const err = searchParams.get("auth_error");
    if (err === "expired") {
      return "El enlace de acceso ya fue utilizado o expiró. Inicia sesión aquí para continuar.";
    }
    if (err === "handoff_failed") {
      return "No se pudo transferir tu sesión automáticamente. Inicia sesión aquí para continuar.";
    }
    if (err === "callback_failed" || searchParams.get("error") === "auth") {
      return "No se pudo completar el inicio de sesión. Intenta de nuevo.";
    }
    return null;
  });

  const [sharedBanner, setSharedBanner] = useState<string | null>(() => {
    const err = searchParams.get("share_error");
    if (err === "sw_not_ready") {
      return "Abre Colibrí una vez y vuelve a compartir la captura para activarlo en el menú de Android.";
    }
    if (err === "parse_failed") {
      return "No se pudo leer la captura compartida. Puedes adjuntarla directamente con el botón de imagen.";
    }
    return null;
  });

  // Preserve root `/` on `colibri-bosque.vercel.app` instead of rewriting browser URL to `/colibri`
  const cleanBasePath = pathname === "/" ? "/" : "/colibri";

  // Clean transient `?install=1` / `?auth_error=...` params from the address bar after hydrating initial state
  useEffect(() => {
    if (
      searchParams.get("install") !== "1" &&
      !searchParams.get("auth_error") &&
      !searchParams.get("error")
    ) {
      return;
    }
    router.replace(cleanBasePath, { scroll: false });
  }, [cleanBasePath, router, searchParams]);

  // Consume Android Share Target screenshot/text saved by the Service Worker in Cache API
  useEffect(() => {
    if (!ready || (supabaseConfigured && !user)) return;
    if (searchParams.get("shared") !== "1") return;
    let cancelled = false;

    void (async () => {
      let compressedTooLarge = false;
      const payload = await consumeSharedColibriPayload(undefined, async (blob) => {
        const compressed = await compressImageForVision(blob, {
          maxDimension: 1600,
          quality: 0.85,
          skipIfBelowBytes: 220 * 1024,
          maxSkipDimension: 2048,
        });
        if (compressed.compressedBytes > MAX_COMPRESSED_IMAGE_BYTES) {
          compressedTooLarge = true;
          return "";
        }
        return compressed.dataUrl;
      });
      if (cancelled) return;

      if (payload?.rejectedReason === "unsupported_type") {
        setSharedBanner("Formato no soportado. Comparte una foto o imagen PNG, JPEG, WEBP o HEIC.");
      } else if (payload?.rejectedReason === "too_large" || compressedTooLarge) {
        setSharedBanner("La imagen compartida supera el límite permitido.");
      } else if (payload && (payload.imageDataUrl || payload.text)) {
        assistantApiRef.current?.attachSharedPayload({
          imageDataUrl: payload.imageDataUrl,
          text: payload.text,
        });
        setSharedBanner(
          payload.imageDataUrl
            ? "Imagen recibida desde Android. Escribe o dicta qué quieres analizar o registrar."
            : "Texto recibido desde Android."
        );
      }

      router.replace(cleanBasePath, { scroll: false });
    })();

    return () => {
      cancelled = true;
    };
  }, [cleanBasePath, ready, router, searchParams, supabaseConfigured, user]);

  // Strictly triggered by direct user click (respects Chrome Android gesture requirement)
  const handleInstallClick = useCallback(async () => {
    const outcome = await triggerNativeInstallPrompt();
    if (outcome === "accepted") {
      setDismissedInstallBanner(true);
    }
  }, [triggerNativeInstallPrompt]);

  const handleVoiceErrorCode = useCallback((code: string) => {
    if (
      voiceColdStartRef.current &&
      (code === "not-allowed" || code === "aborted" || code === "start-failed")
    ) {
      voiceColdStartRef.current = false;
      setShowTapToSpeakCta(true);
      return true;
    }
    return false;
  }, []);

  const handleTapToSpeak = useCallback(() => {
    setShowTapToSpeakCta(false);
    assistantApiRef.current?.startVoice();
  }, []);

  const handleNoopClose = useCallback(() => {}, []);

  const handleResetThreadClick = useCallback(() => {
    if (!confirmReset) {
      setConfirmReset(true);
      if (confirmResetTimerRef.current) clearTimeout(confirmResetTimerRef.current);
      confirmResetTimerRef.current = setTimeout(() => {
        setConfirmReset(false);
        confirmResetTimerRef.current = null;
      }, 3500);
      return;
    }
    if (confirmResetTimerRef.current) {
      clearTimeout(confirmResetTimerRef.current);
      confirmResetTimerRef.current = null;
    }
    setConfirmReset(false);
    assistantApiRef.current?.resetThread();
  }, [confirmReset]);

  useEffect(() => {
    return () => {
      if (confirmResetTimerRef.current) clearTimeout(confirmResetTimerRef.current);
    };
  }, []);

  const handleUsageReported = useCallback((usage: AiRequestUsageMeta) => {
    setLastUsage(usage);
    setSessionSpend((prev) => ({
      usd: prev.usd + usage.estimatedCostUsd,
      reqs: prev.reqs + 1,
      tokens: prev.tokens + usage.totalTokens,
    }));
  }, []);

  if (!ready || (supabaseConfigured && user && saasLoading)) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex h-[100dvh] flex-col items-center justify-center gap-3 bg-canvas px-4 text-muted relative z-10"
      >
        <HummingbirdMascot size={64} animated flying facing="right" />
        <p className="text-xs font-medium">Despertando a Colibrí…</p>
        <BootRecoveryHint onRetry={user ? refreshSaasSession : undefined} />
      </div>
    );
  }

  if (supabaseConfigured && !user) {
    if (isFinanceHostClient) {
      return <ColibriFinanceLoginScreen errorHint={authErrorHint} />;
    }
    if (isColibriChatHostClient) {
      return <ColibriChatLoginScreen errorHint={authErrorHint} />;
    }
    return <LoginScreen errorHint={authErrorHint} />;
  }

  // Colibrí chat host is owner-only (fail-closed when the role check could not be confirmed)
  if (supabaseConfigured && isColibriChatHostClient && !saasSession?.isOwner) {
    return (
      <ColibriOwnerOnlyNotice
        userEmail={user?.email ?? saasSession?.userEmail ?? null}
        roleCheckFailed={!saasSession}
        onRetry={refreshSaasSession}
      />
    );
  }

  // Fail-closed: if authenticated and role check failed on finance host, treat as SaaS finance context
  const effectiveIsSaas = isSaasCustomer || (isFinanceHostClient && !saasSession?.isOwner);

  const shouldShowInstallBanner =
    !isStandalone &&
    !isInstalled &&
    !dismissedInstallBanner &&
    (installRequested || canPromptNative || isIosBrowser);

  return (
    <div
      ref={rootRef}
      className="relative z-20 mx-auto flex h-[100dvh] w-full max-w-2xl flex-col bg-canvas md:border-x md:border-line/70"
    >
      <a
        href="#colibri-chat-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[90] focus:rounded-xl focus:border focus:border-primary focus:bg-canvas focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-ink"
      >
        Saltar al chat con Colibrí
      </a>

      {/* Pure Colibrí Minimal Header */}
      <header className="flex items-center justify-between gap-2 border-b border-line bg-surface-raised/95 px-3.5 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-primary/40 bg-surface-soft overflow-hidden">
            <HummingbirdMascot size={38} animated={false} facing="right" />
          </span>
          <div className="min-w-0">
            <h1 className="text-base font-bold tracking-tight text-ink truncate">
              Colibrí
            </h1>
            <p className="text-[11px] text-subtle truncate">
              {cloudStatus === "syncing"
                ? "Sincronizando…"
                : effectiveIsSaas
                  ? "Finanzas personales · Voz y capturas"
                  : "Tickets IBKR · Recordatorios · Actividades"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {effectiveIsSaas ? (
            <>
              {saasSession?.quota && (
                <button
                  type="button"
                  onClick={openPlanModal}
                  aria-label={`Cuota IA: ${saasSession.quota.chatUsed} de ${saasSession.quota.chatLimit} mensajes usados`}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-line bg-surface-soft px-2.5 text-[11px] font-semibold text-ink hover:border-primary/50 transition tabular-nums cursor-pointer"
                >
                  <Gauge size={12} className="text-primary-bright shrink-0" aria-hidden="true" />
                  <span>
                    {saasSession.quota.chatUsed}/{saasSession.quota.chatLimit}
                  </span>
                </button>
              )}
              <Link
                href="/finanzas"
                className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 text-xs font-semibold text-ink hover:border-primary/50 hover:text-primary-bright transition"
              >
                <Wallet size={13} aria-hidden="true" />
                <span>Finanzas</span>
              </Link>
            </>
          ) : (
            <ColibriSpendPill
              sessionDeltaUsd={sessionSpend.usd}
              sessionDeltaRequests={sessionSpend.reqs}
              sessionDeltaTokens={sessionSpend.tokens}
              lastUsage={lastUsage}
            />
          )}
          <button
            type="button"
            onClick={() => assistantApiRef.current?.toggleMemory()}
            aria-label="Memoria de Colibrí"
            title="Memoria de Colibrí"
            className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-xl border border-line bg-surface-soft text-muted hover:border-primary hover:text-ink transition cursor-pointer"
          >
            <Brain size={14} aria-hidden="true" />
          </button>
          {hasMessages && (
            <button
              type="button"
              onClick={() => assistantApiRef.current?.toggleSearch()}
              aria-label="Buscar en el chat"
              title="Buscar en el historial (⌘F)"
              className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-xl border border-line bg-surface-soft text-muted hover:border-primary hover:text-ink transition cursor-pointer"
            >
              <Search size={14} aria-hidden="true" />
            </button>
          )}
          {hasMessages && (
            <button
              type="button"
              onClick={handleResetThreadClick}
              aria-label={confirmReset ? "Confirmar limpiar conversación" : "Nueva conversación"}
              title={confirmReset ? "Toca otra vez para limpiar" : "Nueva charla"}
              className={`inline-flex min-h-11 sm:min-h-9 items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-medium transition cursor-pointer ${
                confirmReset
                  ? "border-warning-line bg-warning-soft text-warning"
                  : "min-w-11 sm:min-w-9 border-line bg-surface-soft text-muted hover:border-primary hover:text-ink"
              }`}
            >
              <RotateCcw size={14} aria-hidden="true" />
              {confirmReset && <span>¿Limpiar?</span>}
            </button>
          )}
        </div>
      </header>

      {/* Gesture-Safe Android Install Banner / Fallback Guide */}
      {shouldShowInstallBanner && (
        <div className="border-b border-primary/35 bg-primary/10 px-3.5 py-2.5">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-surface-raised overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/icons/colibri-96.png?v=5"
                  alt=""
                  width={26}
                  height={26}
                  className="h-6 w-6 object-contain"
                />
              </span>

              {canPromptNative ? (
                <div className="min-w-0 flex-1 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">
                      Instala Colibrí como app aparte
                    </p>
                    <p className="text-[11px] text-muted">
                      Ícono propio en tu pantalla de inicio.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleInstallClick()}
                    className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-on-primary shadow-xs transition hover:bg-primary/90 active:scale-95 shrink-0 cursor-pointer"
                  >
                    <Download size={13} aria-hidden="true" />
                    <span>Instalar Colibrí</span>
                  </button>
                </div>
              ) : isIosBrowser ? (
                <div className="min-w-0 flex-1 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">
                      Instala Colibrí en tu iPhone
                    </p>
                    <p className="text-[11px] text-muted">
                      Guía visual en 3 toques desde Safari.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInstallGuideOpen(true)}
                    className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-on-primary shadow-xs transition hover:bg-primary/90 active:scale-95 shrink-0 cursor-pointer"
                  >
                    <Smartphone size={13} aria-hidden="true" />
                    <span>Cómo instalar</span>
                  </button>
                </div>
              ) : (
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-semibold text-ink flex items-center gap-1.5">
                    <Smartphone size={13} className="text-primary-bright shrink-0" />
                    <span>Instalar Colibrí en tu teléfono</span>
                  </p>
                  <p className="text-[11px] text-muted leading-snug">
                    Toca el menú <strong className="text-ink">⋮</strong> arriba a la derecha →{" "}
                    <strong className="text-ink">Instalar aplicación</strong> /{" "}
                    <strong className="text-ink">Agregar a la pantalla principal</strong>.
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setDismissedInstallBanner(true)}
              aria-label="Ocultar aviso de instalación"
              className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-subtle hover:text-ink shrink-0 cursor-pointer"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Android Share Sheet feedback banner */}
      {sharedBanner && (
        <div className="flex items-center justify-between gap-2 border-b border-primary/30 bg-primary/10 px-3.5 py-2 text-[11px] text-ink">
          <span>{sharedBanner}</span>
          <button
            type="button"
            onClick={() => setSharedBanner(null)}
            aria-label="Ocultar aviso"
            className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-subtle hover:text-ink shrink-0 cursor-pointer"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Friendly 1-tap Voice Fallback if Android blocked ungestured cold-start mic */}
      {showTapToSpeakCta && (
        <div className="border-b border-line bg-surface-raised/90 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <span className="text-xs text-muted">
            Toca para activar el micrófono y dictar a Colibrí:
          </span>
          <button
            type="button"
            onClick={handleTapToSpeak}
            className="btn-primary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Mic size={13} aria-hidden="true" />
            Hablar ahora
          </button>
        </div>
      )}

      {/* Full-Height Conversational Assistant */}
      <main id="colibri-chat-main" tabIndex={-1} className="flex min-h-0 flex-1 flex-col">
        <BosqueAiAssistant
          isOpen
          autoListenToken={autoListenToken}
          autoCameraToken={autoCameraToken}
          confirmMinCardId={activeConfirmMinCardId}
          onConfirmMinCardHandled={() => {
            if (confirmMinCardParam) {
              setHandledConfirmMinCardId(confirmMinCardParam);
              router.replace(cleanBasePath, { scroll: false });
            }
          }}
          onCloseModal={handleNoopClose}
          onActivitiesMutated={refreshFromCloud}
          apiRef={assistantApiRef}
          onVoiceErrorCode={handleVoiceErrorCode}
          onUsageReported={handleUsageReported}
          onHasMessagesChange={setHasMessages}
        />
      </main>

      {installGuideOpen && (
        <InstallFinanceAppModal
          mode={installMode}
          canPromptNative={canPromptNative}
          identityOverride={installIdentity}
          onTriggerNative={handleInstallClick}
          onClose={() => setInstallGuideOpen(false)}
        />
      )}
    </div>
  );
}
