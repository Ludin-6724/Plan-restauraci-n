"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, Mic, Smartphone, X } from "lucide-react";
import { useData } from "@/lib/data-context";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { LoginScreen } from "@/components/auth/LoginScreen";
import {
  BosqueAiAssistant,
  type BosqueAiAssistantHandle,
} from "./bosque-ai-assistant";
import { HummingbirdMascot } from "./hummingbird-mascot";
import { consumeSharedColibriPayload } from "../utils/share-payload";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function subscribeStandalone(callback: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia("(display-mode: standalone)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getStandaloneClient(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    Boolean(window.matchMedia?.("(display-mode: standalone)").matches)
  );
}

function getStandaloneServer(): boolean {
  return false;
}

/**
 * Pure standalone full-screen (100dvh) Colibrí experience (`/colibri`).
 * - Pure Colibrí identity only (no Bosque branding clutter).
 * - Prominent floating "Instalar Colibrí" pill when opened in a browser tab.
 * - Supports `?voice=1` 1-tap launch and `?shared=1` Android Share Target handoff.
 */
export function ColibriStandaloneView() {
  const { ready, user, cloudStatus, refreshFromCloud } = useData();
  const supabaseConfigured = isSupabaseConfigured();
  const searchParams = useSearchParams();
  const router = useRouter();

  const assistantApiRef = useRef<BosqueAiAssistantHandle | null>(null);
  const voiceColdStartRef = useRef(searchParams.get("voice") === "1");

  const [autoListenToken] = useState(() =>
    searchParams.get("voice") === "1" ? 1 : 0
  );
  const [showTapToSpeakCta, setShowTapToSpeakCta] = useState(false);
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
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallGuide, setShowInstallGuide] = useState(
    () => searchParams.get("install") === "1"
  );
  const [dismissedFloatingInstall, setDismissedFloatingInstall] = useState(false);

  const isStandalone = useSyncExternalStore(
    subscribeStandalone,
    getStandaloneClient,
    getStandaloneServer
  );

  // Clean `?install=1` from URL once initial install prompt state is hydrated
  useEffect(() => {
    if (searchParams.get("install") !== "1") return;
    router.replace("/colibri", { scroll: false });
  }, [router, searchParams]);
  useEffect(() => {
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setShowInstallGuide(false);
      setDismissedFloatingInstall(true);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  // Consume Android Share Target screenshot/text saved by the Service Worker in Cache API.
  // Wait until auth/data is ready so `<BosqueAiAssistant />` is mounted and `assistantApiRef` is attached.
  useEffect(() => {
    if (!ready || (supabaseConfigured && !user)) return;
    if (searchParams.get("shared") !== "1") return;
    let cancelled = false;

    void (async () => {
      const payload = await consumeSharedColibriPayload();
      if (cancelled) return;

      if (payload?.rejectedReason === "unsupported_type") {
        setSharedBanner("Formato no soportado. Comparte una imagen PNG, JPEG o WEBP.");
      } else if (payload?.rejectedReason === "too_large") {
        setSharedBanner("La imagen compartida supera el límite de 5 MB.");
      } else if (payload && (payload.imageDataUrl || payload.text)) {
        assistantApiRef.current?.attachSharedPayload({
          imageDataUrl: payload.imageDataUrl,
          text: payload.text,
        });
        setSharedBanner(
          payload.imageDataUrl
            ? "Captura recibida desde Android. Escribe o dicta qué quieres analizar o registrar."
            : "Texto recibido desde Android."
        );
      }

      router.replace("/colibri", { scroll: false });
    })();

    return () => {
      cancelled = true;
    };
  }, [ready, router, searchParams, supabaseConfigured, user]);

  const handleInstallClick = useCallback(async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") {
          setDismissedFloatingInstall(true);
          setShowInstallGuide(false);
        }
      } finally {
        setDeferredPrompt(null);
      }
      return;
    }
    setShowInstallGuide((prev) => !prev);
  }, [deferredPrompt]);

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

  const handleNoopClose = useCallback(() => {
    // Standalone page navigates directly when opening manual views
  }, []);

  if (!ready) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center gap-3 text-muted relative z-10">
        <HummingbirdMascot size={64} animated flying facing="right" />
        <p className="text-xs font-medium">Despertando a Colibrí…</p>
      </div>
    );
  }

  if (supabaseConfigured && !user) {
    return <LoginScreen />;
  }

  return (
    <div className="relative z-20 mx-auto flex h-[100dvh] w-full max-w-2xl flex-col bg-canvas/94 backdrop-blur-md md:border-x md:border-line/70">
      {/* Pure Colibrí Minimal Header */}
      <header className="flex items-center justify-between gap-2 border-b border-line bg-surface-raised/95 px-3.5 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-emerald-500/40 bg-surface-soft overflow-hidden">
            <HummingbirdMascot size={38} animated={false} facing="right" />
          </span>
          <div className="min-w-0">
            <h1 className="text-base font-bold tracking-tight text-ink truncate">
              Colibrí
            </h1>
            <p className="text-[11px] text-subtle truncate">
              {cloudStatus === "syncing"
                ? "Sincronizando…"
                : "Tickets IBKR · Recordatorios · Actividades"}
            </p>
          </div>
        </div>
      </header>

      {/* Android Share Sheet feedback banner */}
      {sharedBanner && (
        <div className="flex items-center justify-between gap-2 border-b border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-[11px] text-ink">
          <span>{sharedBanner}</span>
          <button
            type="button"
            onClick={() => setSharedBanner(null)}
            aria-label="Ocultar aviso"
            className="rounded p-0.5 text-subtle hover:text-ink"
          >
            <X size={13} />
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
            className="btn-primary !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5 shrink-0"
          >
            <Mic size={13} />
            Hablar ahora
          </button>
        </div>
      )}

      {/* Full-Height Conversational Assistant */}
      <div className="flex min-h-0 flex-1 flex-col">
        <BosqueAiAssistant
          isOpen
          autoListenToken={autoListenToken}
          onCloseModal={handleNoopClose}
          onActivitiesMutated={refreshFromCloud}
          apiRef={assistantApiRef}
          onVoiceErrorCode={handleVoiceErrorCode}
        />
      </div>

      {/* Floating "Instalar Colibrí" Pill + Contextual Sheet (visible in browser until installed) */}
      {!isStandalone && !dismissedFloatingInstall && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[5.1rem] z-30 mx-auto flex max-w-2xl flex-col items-end gap-2 px-3.5">
          {showInstallGuide && (
            <div className="pointer-events-auto w-full max-w-sm rounded-2xl border border-emerald-500/45 bg-surface-raised/98 p-3.5 text-xs text-ink shadow-2xl backdrop-blur-md">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <Smartphone size={16} className="mt-0.5 shrink-0 text-primary-bright" />
                  <div className="space-y-1.5">
                    <p className="font-semibold text-ink">
                      Instalar Colibrí en tu pantalla de inicio
                    </p>
                    <ol className="list-decimal pl-4 space-y-1 text-[11px] text-muted leading-relaxed">
                      <li>
                        En Chrome toca el menú <strong>⋮</strong> (arriba a la derecha) →{" "}
                        <strong>Agregar a la pantalla principal</strong> →{" "}
                        <strong>Instalar</strong> o <strong>Crear acceso directo</strong>.
                      </li>
                      <li>
                        <strong>Si Chrome dice que Bosque ya está instalada:</strong> mantén
                        presionado el ícono de Bosque en tu inicio y arrastra{" "}
                        <strong>Colibrí</strong> afuera como ícono propio.
                      </li>
                    </ol>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInstallGuide(false)}
                  aria-label="Cerrar instrucciones"
                  className="rounded-lg p-1 text-subtle hover:text-ink"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          <div className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-emerald-500/55 bg-surface-raised/95 p-1 pr-1.5 shadow-xl backdrop-blur-md">
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-500 active:scale-95"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icons/colibri-mascot.png?v=2"
                alt=""
                width={20}
                height={20}
                className="h-5 w-5 rounded-full object-contain"
              />
              <span>Instalar Colibrí</span>
              <Download size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setShowInstallGuide(false);
                setDismissedFloatingInstall(true);
              }}
              aria-label="Ocultar botón de instalar"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-subtle hover:bg-surface-soft hover:text-ink transition"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
