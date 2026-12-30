"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, CheckCircle2, ChevronDown, ChevronUp, Share, Smartphone, X } from "lucide-react";
import { isInstallBannerSnoozed } from "@/lib/pwa/install-platform";
import {
  detectClientOs,
  detectPushEnvironment,
  formatClientOsTargetEs,
  getExistingPushRegistration,
  isPushBannerSnoozed,
  notifyPushSubscriptionChanged,
  shouldShowPushOnboardingBanner,
  snoozePushBanner,
  subscribeDeviceToPush,
  subscribePushStatusChanged,
  type ClientOsKind,
  type PushEnvironmentInfo,
} from "../push-client";

interface PushOnboardingBannerProps {
  variant: "finance" | "bosque";
  /**
   * When true (Colibrí Finanzas shell), defers to the mobile Install PWA banner
   * if the app is not yet installed and the install banner has not been snoozed,
   * preventing two top banners from stacking simultaneously.
   */
  suppressWhenInstallBannerActive?: boolean;
}

function detectBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Guatemala";
  } catch {
    return "America/Guatemala";
  }
}

export function PushOnboardingBanner({
  variant,
  suppressWhenInstallBannerActive = false,
}: PushOnboardingBannerProps) {
  const isFinance = variant === "finance";
  const [checked, setChecked] = useState(false);
  const [env, setEnv] = useState<PushEnvironmentInfo>({
    status: "unsupported",
    isIos: false,
    isStandalone: false,
  });
  const [os, setOs] = useState<ClientOsKind>("other");
  const [subscribed, setSubscribed] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    "unsupported"
  );
  const [snoozed, setSnoozed] = useState(true);
  const [installBannerVisible, setInstallBannerVisible] = useState(false);
  const [publicKey, setPublicKey] = useState<string | null>(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null
  );
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [justActivated, setJustActivated] = useState(false);
  const [showIosSteps, setShowIosSteps] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const inspectState = useCallback(async () => {
    const nextEnv = detectPushEnvironment();
    const nextOs = detectClientOs();
    const nextPerm: NotificationPermission | "unsupported" =
      typeof window !== "undefined" && "Notification" in window
        ? Notification.permission
        : "unsupported";
    const nextSnoozed = isPushBannerSnoozed();
    const isMobileViewport =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(max-width: 1023px)").matches);
    const nextInstallBannerActive = Boolean(
      suppressWhenInstallBannerActive &&
        isMobileViewport &&
        !nextEnv.isStandalone &&
        !isInstallBannerSnoozed()
    );

    let nextSubscribed = false;
    if (nextEnv.status === "supported") {
      try {
        const reg = await getExistingPushRegistration();
        const sub = await reg?.pushManager.getSubscription();
        nextSubscribed = Boolean(sub);
      } catch {
        nextSubscribed = false;
      }
    }

    setEnv(nextEnv);
    setOs(nextOs);
    setPermission(nextPerm);
    setSnoozed(nextSnoozed);
    setInstallBannerVisible(nextInstallBannerActive);
    setSubscribed(nextSubscribed);
    setChecked(true);

    // Pre-fetch public VAPID key only if not already inlined in env
    if (
      nextEnv.status === "supported" &&
      !nextSubscribed &&
      !nextSnoozed &&
      !publicKey
    ) {
      try {
        const res = await fetch("/api/push/subscribe", { cache: "no-store" });
        if (res.ok) {
          const json = (await res.json()) as { publicKey?: string | null };
          if (json.publicKey) setPublicKey(json.publicKey);
        }
      } catch {
        /* ignore */
      }
    }
  }, [publicKey, suppressWhenInstallBannerActive]);

  useEffect(() => {
    let cancelled = false;
    const run = () => {
      if (!cancelled) void inspectState();
    };

    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let cancelIdle: (() => void) | null = null;
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(run, { timeout: 1200 });
      cancelIdle = () => w.cancelIdleCallback?.(id);
    } else {
      const id = window.setTimeout(run, 600);
      cancelIdle = () => window.clearTimeout(id);
    }

    const unsubscribe = subscribePushStatusChanged(() => {
      if (!cancelled) void inspectState();
    });

    return () => {
      cancelled = true;
      cancelIdle?.();
      unsubscribe();
    };
  }, [inspectState]);

  const handleDismiss = () => {
    snoozePushBanner(7);
    setSnoozed(true);
    setJustActivated(false);
  };

  const handleActivate = async () => {
    if (busy || env.status !== "supported") return;
    const vapidKey = publicKey || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
    if (!vapidKey) {
      setFeedback("Falta configurar las llaves VAPID en el servidor.");
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      // CRITICAL for iOS WebKit: invoke requestPermission() synchronously inside click handler
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        setFeedback(
          env.isIos && env.isStandalone
            ? `Permiso bloqueado. En iPhone ve a Configuración → Notificaciones → ${isFinance ? "Finanzas" : "Bosque"}.`
            : "Permiso denegado en el navegador."
        );
        return;
      }

      const subRes = await subscribeDeviceToPush(vapidKey);
      if (!subRes.ok) {
        setFeedback(subRes.error);
        return;
      }

      // Sync timezone silently if user has no saved push_preferences row yet
      try {
        const prefRes = await fetch("/api/push/preferences", { cache: "no-store" });
        if (prefRes.ok) {
          const pjson = (await prefRes.json()) as {
            preferences?: Record<string, unknown>;
            hasSaved?: boolean;
          };
          if (pjson.preferences && !pjson.hasSaved) {
            void fetch("/api/push/preferences", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...pjson.preferences,
                timezone: detectBrowserTimezone(),
              }),
            }).catch(() => {});
          }
        }
      } catch {
        /* non-blocking */
      }

      setSubscribed(true);
      setJustActivated(true);
      setFeedback("¡Alertas activas! Toca «Probar» para confirmar que llegan.");
      notifyPushSubscriptionChanged();
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "No se pudieron activar las notificaciones."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSendTest = async () => {
    if (testing) return;
    setTesting(true);
    try {
      const res = await fetch("/api/push/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "test",
          surface: isFinance ? "finance" : "bosque",
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        sent?: number;
        error?: string;
      };
      if (res.ok && (json.sent ?? 0) > 0) {
        setFeedback("✓ Notificación de prueba enviada.");
        window.setTimeout(() => setJustActivated(false), 4500);
      } else {
        setFeedback(json.error || "No se pudo enviar la prueba.");
      }
    } catch {
      setFeedback("Error de red al probar.");
    } finally {
      setTesting(false);
    }
  };

  if (!checked) return null;

  const osTarget = formatClientOsTargetEs(os);
  const appName = isFinance ? "Finanzas" : "Bosque";
  const containerClass = isFinance
    ? "border-b border-primary/25 bg-primary/8 px-3.5 sm:px-6 py-2"
    : "mb-3 rounded-2xl border border-primary/30 bg-primary/10 px-3.5 py-2.5";

  // Brief post-activation confirmation strip with 1-tap "Probar"
  if (justActivated) {
    return (
      <div role="status" aria-live="polite" className={containerClass}>
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2
              size={15}
              className="text-primary-bright shrink-0"
              aria-hidden="true"
            />
            <span className="text-ink font-medium truncate">
              {feedback || `Notificaciones activadas en ${osTarget}.`}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={testing}
              onClick={() => void handleSendTest()}
              className="btn-secondary min-h-9 !py-1 !px-3 text-xs font-semibold cursor-pointer"
            >
              {testing ? "Enviando…" : "Probar"}
            </button>
            <button
              type="button"
              onClick={() => setJustActivated(false)}
              aria-label="Cerrar confirmación"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-muted hover:text-ink cursor-pointer"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const mode = shouldShowPushOnboardingBanner({
    env,
    subscribed,
    permission,
    snoozed,
    suppressForInstallBanner: installBannerVisible,
    allowIosInstallGuide: !isFinance,
  });

  if (mode === "hidden") return null;

  if (mode === "ios_install_guide") {
    const inApp = env.status === "ios_in_app_browser";
    return (
      <div role="region" aria-label="Recomendación para iOS" className={containerClass}>
        <div className="mx-auto max-w-6xl space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Smartphone
                size={15}
                className="text-primary-bright shrink-0"
                aria-hidden="true"
              />
              <span className="text-ink font-medium truncate">
                Instala {appName} en {osTarget} para recibir notificaciones
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowIosSteps((v) => !v)}
                className="btn-secondary min-h-9 !py-1 !px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Ver pasos</span>
                {showIosSteps ? (
                  <ChevronUp size={13} aria-hidden="true" />
                ) : (
                  <ChevronDown size={13} aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Ocultar recomendación por 7 días"
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-muted hover:text-ink cursor-pointer"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          </div>

          {showIosSteps && (
            <p className="text-[11px] text-muted leading-relaxed pl-6">
              {inApp ? (
                <>
                  Primero abre este enlace en <strong className="text-ink">Safari</strong>,
                  luego toca{" "}
                </>
              ) : (
                <>En Safari toca </>
              )}
              <span className="inline-flex items-center gap-0.5 font-semibold text-ink">
                <Share size={11} aria-hidden="true" /> Compartir
              </span>{" "}
              → <strong className="text-ink">Agregar a pantalla de inicio</strong>, abre{" "}
              <strong className="text-ink">{appName}</strong> desde el ícono y podrás
              activar las alertas en 1 toque.
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div role="region" aria-label="Activar notificaciones push" className={containerClass}>
      <div className="mx-auto max-w-6xl space-y-1 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BellRing
              size={15}
              className="text-primary-bright shrink-0"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-ink font-semibold truncate">
                Activa las alertas en {osTarget}
              </p>
              <p className="text-[11px] text-muted truncate hidden sm:block">
                {isFinance
                  ? "Cortes de tarjeta, pagos mínimos, cobros recurrentes y resumen semanal."
                  : "Recordatorios de calendario, finanzas y tu rutina diaria."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleActivate()}
              className="btn-primary min-h-10 sm:min-h-9 !py-1.5 !px-3.5 text-xs font-semibold cursor-pointer"
            >
              {busy ? "Activando…" : "Activar"}
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Ocultar aviso de notificaciones por 7 días"
              className="inline-flex min-h-10 min-w-10 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:text-ink cursor-pointer"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
        {feedback && <p className="text-[11px] text-warning pl-6">{feedback}</p>}
      </div>
    </div>
  );
}
