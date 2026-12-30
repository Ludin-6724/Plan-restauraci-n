"use client";

import { useState, useSyncExternalStore } from "react";
import { Download, Smartphone, X } from "lucide-react";
import { usePwaInstallState } from "@/features/ai-agent/utils/pwa-install-store";
import {
  resolvePwaInstallIdentity,
  type PwaInstallIdentity,
} from "@/lib/pwa/host-manifest";
import {
  detectPwaInstallGuidance,
  isInstallBannerSnoozed,
  isIosGuidanceMode,
  snoozeInstallBanner,
  type PwaInstallGuidanceMode,
} from "@/lib/pwa/install-platform";
import { InstallFinanceAppModal } from "./InstallFinanceAppModal";

const noopSubscribe = () => () => {};

function getClientUserAgent(): string {
  return typeof navigator !== "undefined" ? navigator.userAgent : "";
}

function getClientTouchPoints(): number {
  return typeof navigator !== "undefined" ? navigator.maxTouchPoints || 0 : 0;
}

function getClientHost(): string {
  return typeof window !== "undefined" ? window.location.host : "";
}

export function useFinanceInstallGuidance(): {
  mode: PwaInstallGuidanceMode;
  identity: PwaInstallIdentity;
  canPromptNative: boolean;
  isStandalone: boolean;
  isInstalled: boolean;
  triggerNativeInstallPrompt: () => Promise<"accepted" | "dismissed" | "unavailable">;
} {
  const state = usePwaInstallState();
  const userAgent = useSyncExternalStore(noopSubscribe, getClientUserAgent, () => "");
  const maxTouchPoints = useSyncExternalStore(
    noopSubscribe,
    getClientTouchPoints,
    () => 0
  );
  const host = useSyncExternalStore(noopSubscribe, getClientHost, () => "");

  const mode = detectPwaInstallGuidance({
    userAgent,
    maxTouchPoints,
    canPromptNative: state.canPromptNative,
    isStandalone: state.isStandalone,
    isInstalled: state.isInstalled,
  });

  const identity = resolvePwaInstallIdentity(host);

  return {
    mode,
    identity,
    ...state,
  };
}

interface InstallFinanceAppButtonProps {
  variant: "banner" | "sidebar" | "menu-row" | "topbar" | "card";
  onOpenExternalGuide?: () => void;
  /** Optional callback after opening modal (e.g., to close a surrounding mobile drawer). */
  onOpened?: () => void;
}

export function InstallFinanceAppButton({
  variant,
  onOpenExternalGuide,
  onOpened,
}: InstallFinanceAppButtonProps) {
  const {
    mode,
    identity,
    canPromptNative,
    isStandalone,
    isInstalled,
    triggerNativeInstallPrompt,
  } = useFinanceInstallGuidance();

  const [guideOpen, setGuideOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(() =>
    isInstallBannerSnoozed()
  );
  const [feedback, setFeedback] = useState<string | null>(null);

  const alreadyInstalled = isStandalone || isInstalled || mode === "standalone";
  const isIos = isIosGuidanceMode(mode);

  const handleInstallAction = async () => {
    setFeedback(null);
    if (canPromptNative && mode === "native_prompt") {
      const outcome = await triggerNativeInstallPrompt();
      if (outcome === "accepted") {
        setFeedback(
          `${identity.appName} se está agregando a tu pantalla de inicio.`
        );
        setBannerDismissed(true);
        setGuideOpen(false);
        return;
      }
      if (outcome === "dismissed") {
        return;
      }
    }
    if (onOpenExternalGuide) {
      onOpenExternalGuide();
      return;
    }
    onOpened?.();
    setGuideOpen(true);
  };

  if (variant === "card") {
    return (
      <>
        <section className="rounded-2xl border border-line bg-surface-soft/45 p-3.5 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-surface-raised overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={identity.iconSrc}
                alt=""
                width={40}
                height={40}
                className="h-full w-full object-cover"
              />
            </span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <h3 className="text-xs font-semibold text-ink">
                {alreadyInstalled
                  ? `${identity.homeScreenName} instalada en este dispositivo`
                  : isIos
                    ? `Instala ${identity.homeScreenName} en tu iPhone`
                    : `Instala ${identity.homeScreenName} en tu teléfono`}
              </h3>
              <p className="text-[11px] text-muted leading-relaxed">
                {alreadyInstalled
                  ? `Ya estás usando ${identity.appName} como aplicación independiente.`
                  : mode === "native_prompt"
                    ? "Créale su acceso directo en 1 toque y ábrela a pantalla completa."
                    : isIos
                      ? "Crea el ícono en tu iPhone en 3 toques desde Safari para usarla sin barras y con notificaciones."
                      : "Instálala como aplicación independiente en tu pantalla de inicio o escritorio."}
              </p>
            </div>
          </div>

          {!alreadyInstalled && (
            <button
              type="button"
              onClick={() => void handleInstallAction()}
              className="btn-primary w-full min-h-11 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {isIos ? (
                <Smartphone size={14} aria-hidden="true" />
              ) : (
                <Download size={14} aria-hidden="true" />
              )}
              <span>
                {mode === "native_prompt"
                  ? "Instalar en pantalla de inicio"
                  : isIos
                    ? "Ver cómo instalar en iPhone"
                    : "Instalar aplicación"}
              </span>
            </button>
          )}

          {feedback && (
            <p
              role="status"
              aria-live="polite"
              className="text-[11px] text-primary-bright"
            >
              {feedback}
            </p>
          )}
        </section>

        {guideOpen && (
          <InstallFinanceAppModal
            mode={mode}
            canPromptNative={canPromptNative}
            identityOverride={identity}
            onTriggerNative={handleInstallAction}
            onClose={() => setGuideOpen(false)}
          />
        )}
      </>
    );
  }

  if (alreadyInstalled) return null;

  if (variant === "banner") {
    if (bannerDismissed) return null;
    return (
      <>
        <div
          role="region"
          aria-label={`Instalar ${identity.appName}`}
          className="lg:hidden border-b border-primary/30 bg-primary/8 px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-raised overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={identity.iconSrc}
                alt=""
                width={28}
                height={28}
                className="h-full w-full object-cover"
              />
            </span>
            <div className="min-w-0">
              <span className="block text-ink font-semibold truncate leading-tight">
                {isIos
                  ? `Instala ${identity.homeScreenName} en tu iPhone`
                  : `Instala ${identity.homeScreenName} en tu teléfono`}
              </span>
              <span className="block text-[10px] text-muted truncate leading-tight">
                {isIos
                  ? "Guía visual en 3 toques desde Safari"
                  : "Acceso directo a pantalla completa"}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void handleInstallAction()}
              className="btn-primary min-h-10 !py-1.5 !px-3 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
            >
              <Download size={12} aria-hidden="true" />
              <span>
                {mode === "native_prompt"
                  ? "Instalar"
                  : isIos
                    ? "Cómo instalar"
                    : "Instalar app"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                snoozeInstallBanner(7);
                setBannerDismissed(true);
              }}
              aria-label="Ocultar aviso de instalación por 7 días"
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-muted hover:text-ink cursor-pointer"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        {guideOpen && (
          <InstallFinanceAppModal
            mode={mode}
            canPromptNative={canPromptNative}
            identityOverride={identity}
            onTriggerNative={handleInstallAction}
            onClose={() => setGuideOpen(false)}
          />
        )}
      </>
    );
  }

  if (variant === "sidebar") {
    return (
      <>
        <button
          type="button"
          onClick={() => void handleInstallAction()}
          className="w-full min-h-9 rounded-xl border border-primary/35 bg-primary/10 px-2.5 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition-colors motion-reduce:transition-none inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Download size={13} aria-hidden="true" />
          <span>
            {isIos
              ? `Instalar ${identity.homeScreenName} en iPhone`
              : `Instalar ${identity.homeScreenName}`}
          </span>
        </button>

        {guideOpen && (
          <InstallFinanceAppModal
            mode={mode}
            canPromptNative={canPromptNative}
            identityOverride={identity}
            onTriggerNative={handleInstallAction}
            onClose={() => setGuideOpen(false)}
          />
        )}
      </>
    );
  }

  if (variant === "menu-row") {
    return (
      <>
        <button
          type="button"
          onClick={() => void handleInstallAction()}
          className="w-full min-h-12 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left text-xs font-semibold text-primary-bright hover:bg-hover transition-colors motion-reduce:transition-none cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Download size={14} className="shrink-0" aria-hidden="true" />
            <span className="truncate">
              {isIos
                ? `Instalar ${identity.homeScreenName} en tu iPhone`
                : `Instalar ${identity.homeScreenName} en inicio`}
            </span>
          </span>
          <span className="text-[11px] font-medium shrink-0">
            {mode === "native_prompt" ? "1 toque" : "Ver pasos"}
          </span>
        </button>

        {guideOpen && (
          <InstallFinanceAppModal
            mode={mode}
            canPromptNative={canPromptNative}
            identityOverride={identity}
            onTriggerNative={handleInstallAction}
            onClose={() => setGuideOpen(false)}
          />
        )}
      </>
    );
  }

  // "topbar" compact button
  return (
    <>
      <button
        type="button"
        onClick={() => void handleInstallAction()}
        className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-2.5 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition-colors motion-reduce:transition-none cursor-pointer shrink-0"
      >
        <Download size={13} aria-hidden="true" />
        <span className="hidden sm:inline">Instalar app</span>
        <span className="sm:hidden">Instalar</span>
      </button>

      {guideOpen && (
        <InstallFinanceAppModal
          mode={mode}
          canPromptNative={canPromptNative}
          identityOverride={identity}
          onTriggerNative={handleInstallAction}
          onClose={() => setGuideOpen(false)}
        />
      )}
    </>
  );
}
