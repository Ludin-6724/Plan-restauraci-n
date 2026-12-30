"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowDown,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  MoreHorizontal,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
} from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import {
  resolvePwaInstallIdentity,
  type PwaInstallIdentity,
} from "@/lib/pwa/host-manifest";
import {
  isIosGuidanceMode,
  type PwaInstallGuidanceMode,
} from "@/lib/pwa/install-platform";

const noopSubscribe = () => () => {};

function getClientHost(): string {
  return typeof window !== "undefined" ? window.location.host : "";
}

interface InstallFinanceAppModalProps {
  mode: PwaInstallGuidanceMode;
  canPromptNative: boolean;
  onTriggerNative: () => Promise<void> | void;
  onClose: () => void;
  identityOverride?: PwaInstallIdentity;
}

export function InstallFinanceAppModal({
  mode,
  canPromptNative,
  onTriggerNative,
  onClose,
  identityOverride,
}: InstallFinanceAppModalProps) {
  const clientHost = useSyncExternalStore(noopSubscribe, getClientHost, () => "");
  const identity = identityOverride ?? resolvePwaInstallIdentity(clientHost);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const installUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}${identity.startPath}`
      : `https://plan-restauraci-n.vercel.app${identity.startPath}`;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(installUrl);
      setCopied(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copiedTimerRef.current = null;
      }, 3000);
    } catch {
      /* fallback no-op if clipboard unavailable */
    }
  };

  const isIos = isIosGuidanceMode(mode);

  const title = isIos
    ? `Instalar ${identity.homeScreenName} en tu iPhone`
    : mode === "desktop_safari"
      ? `Instalar ${identity.homeScreenName} en tu Mac`
      : `Instalar ${identity.appName}`;

  const subtitle =
    mode === "ios_safari" || mode === "ios_chrome"
      ? "Apple instala las apps web desde el menú Compartir en 3 toques (toma menos de 10 segundos)."
      : mode === "ios_in_app_browser" || mode === "android_in_app_browser"
        ? "Estás dentro de un navegador integrado (WhatsApp / redes). Ábrelo en tu navegador principal para instalar."
        : "Ábrela en 1 toque como app independiente, sin barras del navegador.";

  return (
    <FinanceModalFrame
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      maxWidthClass="max-w-md"
      stickyLayout
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          {mode === "ios_safari" ? (
            <span className="sm:hidden inline-flex items-center gap-1.5 text-[11px] font-semibold text-primary-bright">
              <ArrowDown
                size={13}
                className="shrink-0"
                aria-hidden="true"
              />
              <span>Toca ••• o Compartir abajo</span>
            </span>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary min-h-11 sm:min-h-10 px-4 text-xs font-medium cursor-pointer ml-auto"
          >
            Entendido
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        {/* Home Screen App Preview */}
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface-soft/55 p-3">
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[13px] border border-line-strong bg-surface-raised overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={identity.iconSrc}
              alt={`Ícono de ${identity.homeScreenName}`}
              width={48}
              height={48}
              className="h-full w-full object-cover"
            />
          </span>
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs font-semibold text-ink truncate">
              {identity.appName}
            </p>
            <p className="text-[11px] text-muted leading-snug">
              Ícono en inicio:{" "}
              <strong className="text-ink">{identity.homeScreenName}</strong> ·
              Pantalla completa sin barras
            </p>
          </div>
        </div>

        {/* If native prompt became ready while open, show 1-tap primary CTA */}
        {canPromptNative && (
          <button
            type="button"
            onClick={() => void onTriggerNative()}
            className="btn-primary w-full min-h-11 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download size={15} aria-hidden="true" />
            <span>Instalar ahora en 1 toque</span>
          </button>
        )}

        {/* iOS In-App Browser (WhatsApp, Instagram, Facebook) */}
        {mode === "ios_in_app_browser" && (
          <div className="space-y-3">
            <div className="rounded-xl border border-warning-line bg-warning-soft/35 p-3 text-warning space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <ExternalLink size={14} aria-hidden="true" />
                <span>Primero ábrela en Safari</span>
              </p>
              <p className="text-[11px] leading-relaxed">
                WhatsApp, Instagram y Facebook ocultan la opción «Agregar a inicio»
                dentro de su visor interno.
              </p>
            </div>

            <ol className="space-y-2.5">
              <StepRow
                step={1}
                text={
                  <>
                    Toca el ícono de <strong className="text-ink">Safari</strong>{" "}
                    (brújula) abajo a la derecha, o copia el enlace abajo y pégalo
                    en Safari.
                  </>
                }
              />
              <StepRow
                step={2}
                text={
                  <>
                    Ya en Safari, toca{" "}
                    <span className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-raised px-1.5 py-0.5 font-semibold text-ink">
                      <MoreHorizontal size={11} aria-hidden="true" />
                    </span>{" "}
                    →{" "}
                    <span className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-raised px-1.5 py-0.5 font-semibold text-ink">
                      <Share size={11} aria-hidden="true" /> Compartir
                    </span>{" "}
                    → <strong className="text-ink">Agregar a pantalla de inicio</strong>.
                  </>
                }
              />
            </ol>

            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="btn-primary w-full min-h-11 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check size={14} aria-hidden="true" />
                  <span>Enlace copiado · Pégalo en Safari</span>
                </>
              ) : (
                <>
                  <Copy size={14} aria-hidden="true" />
                  <span>Copiar enlace para Safari</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* iOS Safari (iOS 18 + iOS 26 Compact Bar Visual Guide) */}
        {mode === "ios_safari" && (
          <div className="space-y-3">
            {/* Compact visual illustration of where Share lives in iOS 26 vs classic Safari */}
            <div
              aria-label="Ubicación del botón Compartir en la barra inferior de Safari"
              className="rounded-xl border border-line bg-surface-soft/50 p-3 space-y-2"
            >
              <p className="text-[11px] font-semibold text-ink">
                Dónde tocar en la barra inferior de Safari
              </p>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg border border-primary/35 bg-surface-raised p-2 space-y-1">
                  <span className="block text-[10px] font-semibold text-primary-bright">
                    Safari compacto (iOS 26)
                  </span>
                  <div className="flex items-center gap-1.5 text-ink font-semibold">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-primary/45 bg-primary/12 text-primary-bright">
                      <MoreHorizontal size={14} aria-hidden="true" />
                    </span>
                    <span className="text-subtle">→</span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-soft px-1.5 py-0.5 text-[10px]">
                      <Share size={11} aria-hidden="true" />
                      Compartir
                    </span>
                  </div>
                </div>
                <div className="rounded-lg border border-line bg-surface-raised p-2 space-y-1">
                  <span className="block text-[10px] font-semibold text-muted">
                    Safari barra clásica
                  </span>
                  <div className="flex items-center gap-1.5 text-ink font-semibold">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-primary/45 bg-primary/12 text-primary-bright">
                      <Share size={13} aria-hidden="true" />
                    </span>
                    <span className="text-[10px] text-muted">Directo abajo</span>
                  </div>
                </div>
              </div>
            </div>

            <ol className="space-y-2.5">
              <StepRow
                step={1}
                text={
                  <>
                    En la barra inferior de Safari toca{" "}
                    <span className="inline-flex items-center gap-0.5 rounded-md border border-primary/40 bg-primary/12 px-1.5 py-0.5 font-semibold text-primary-bright">
                      <MoreHorizontal size={11} aria-hidden="true" />
                    </span>{" "}
                    →{" "}
                    <span className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/12 px-1.5 py-0.5 font-semibold text-primary-bright">
                      <Share size={11} aria-hidden="true" /> Compartir
                    </span>{" "}
                    (si ya ves el ícono{" "}
                    <strong className="text-ink">Compartir</strong> abajo, tócalo
                    directo).
                  </>
                }
              />
              <StepRow
                step={2}
                text={
                  <>
                    Desliza hacia arriba en el menú (o toca{" "}
                    <strong className="text-ink">Más</strong>) y elige{" "}
                    <span className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-raised px-1.5 py-0.5 font-semibold text-ink">
                      <PlusSquare size={11} aria-hidden="true" /> Agregar a inicio
                    </span>
                    .
                  </>
                }
              />
              <StepRow
                step={3}
                text={
                  <>
                    Deja activado{" "}
                    <strong className="text-ink">Abrir como app web</strong> y toca{" "}
                    <strong className="text-ink">Agregar</strong> arriba a la
                    derecha. Verás{" "}
                    <strong className="text-ink">{identity.homeScreenName}</strong>{" "}
                    listo en tu inicio.
                  </>
                }
              />
            </ol>

            <p className="rounded-xl border border-line bg-surface-soft/50 px-3 py-2 text-[11px] text-muted leading-relaxed">
              Al abrirla desde el ícono funcionará a pantalla completa sin barras de
              Safari y{" "}
              <strong className="text-ink">{identity.pushBenefitNote}</strong>.
            </p>

            {/* Troubleshooting recovery drawer */}
            <details className="group rounded-xl border border-line bg-surface-raised">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-[11px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
                <span>¿No ves «Agregar a inicio» en tu menú?</span>
                <ChevronDown
                  size={14}
                  className="text-muted shrink-0 transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <div className="border-t border-line px-3 py-2.5 text-[11px] text-muted space-y-1.5 leading-relaxed">
                <p>
                  1. Dentro del menú <strong className="text-ink">Compartir</strong>,
                  desliza hasta el fondo, toca{" "}
                  <strong className="text-ink">Editar acciones…</strong> y activa{" "}
                  <strong className="text-ink">Agregar a pantalla de inicio</strong>.
                </p>
                <p>
                  2. Verifica que estés en <strong className="text-ink">Safari</strong>{" "}
                  normal (no en pestaña Privada ni dentro del visor de WhatsApp o
                  Instagram).
                </p>
              </div>
            </details>
          </div>
        )}

        {/* iOS Chrome / Edge / Firefox */}
        {mode === "ios_chrome" && (
          <div className="space-y-3">
            <ol className="space-y-2.5">
              <StepRow
                step={1}
                text={
                  <>
                    Toca{" "}
                    <span className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/12 px-1.5 py-0.5 font-semibold text-primary-bright">
                      <Share size={11} aria-hidden="true" /> Compartir
                    </span>{" "}
                    en la esquina superior derecha de la barra de direcciones.
                  </>
                }
              />
              <StepRow
                step={2}
                text={
                  <>
                    Desliza hacia arriba y selecciona{" "}
                    <span className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-raised px-1.5 py-0.5 font-semibold text-ink">
                      <PlusSquare size={11} aria-hidden="true" /> Agregar a pantalla de
                      inicio
                    </span>
                    .
                  </>
                }
              />
              <StepRow
                step={3}
                text={
                  <>
                    Toca <strong className="text-ink">Agregar</strong>. Si no ves la
                    opción, copia el enlace y ábrelo en{" "}
                    <strong className="text-ink">Safari</strong>.
                  </>
                }
              />
            </ol>
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="btn-secondary w-full min-h-11 sm:min-h-10 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check size={13} aria-hidden="true" />
                  <span>Enlace copiado · Pégalo en Safari</span>
                </>
              ) : (
                <>
                  <Copy size={13} aria-hidden="true" />
                  <span>Copiar enlace (para abrir en Safari)</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Android In-App Browser */}
        {mode === "android_in_app_browser" && (
          <div className="space-y-3">
            <ol className="space-y-2.5">
              <StepRow
                step={1}
                text={
                  <>
                    Toca el menú{" "}
                    <span className="inline-flex items-center rounded-md border border-line bg-surface-raised px-1.5 py-0.5 font-semibold text-ink">
                      <MoreVertical size={11} aria-hidden="true" />
                    </span>{" "}
                    arriba a la derecha y elige{" "}
                    <strong className="text-ink">Abrir en Chrome</strong>.
                  </>
                }
              />
              <StepRow
                step={2}
                text={
                  <>
                    En Chrome toca <strong className="text-ink">Instalar app</strong>{" "}
                    para crear el acceso directo en 1 toque.
                  </>
                }
              />
            </ol>
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="btn-primary w-full min-h-11 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check size={14} aria-hidden="true" />
                  <span>Enlace copiado · Pégalo en Chrome</span>
                </>
              ) : (
                <>
                  <Copy size={14} aria-hidden="true" />
                  <span>Copiar enlace para Chrome</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Android Manual */}
        {mode === "android_manual" && (
          <ol className="space-y-2.5">
            <StepRow
              step={1}
              text={
                <>
                  Toca el menú{" "}
                  <span className="inline-flex items-center rounded-md border border-line bg-surface-raised px-1.5 py-0.5 font-semibold text-ink">
                    <MoreVertical size={11} aria-hidden="true" />
                  </span>{" "}
                  arriba a la derecha de tu navegador.
                </>
              }
            />
            <StepRow
              step={2}
              text={
                <>
                  Toca <strong className="text-ink">Instalar aplicación</strong> o{" "}
                  <strong className="text-ink">Agregar a pantalla principal</strong> y
                  confirma.
                </>
              }
            />
          </ol>
        )}

        {/* Desktop Safari (macOS) */}
        {mode === "desktop_safari" && (
          <ol className="space-y-2.5">
            <StepRow
              step={1}
              text={
                <>
                  En la barra superior de Safari toca{" "}
                  <strong className="text-ink">Archivo</strong> →{" "}
                  <strong className="text-ink">Agregar al Dock…</strong> (o el botón
                  Compartir).
                </>
              }
            />
            <StepRow
              step={2}
              text={
                <>
                  Confirma en <strong className="text-ink">Agregar</strong> para tener{" "}
                  <strong className="text-ink">{identity.homeScreenName}</strong> como
                  app en tu Dock.
                </>
              }
            />
          </ol>
        )}

        {/* Desktop Other Browsers */}
        {mode === "desktop_manual" && (
          <div className="rounded-xl border border-line bg-surface-soft/50 p-3 flex items-start gap-2.5 text-muted leading-relaxed">
            <Smartphone
              size={15}
              className="text-primary-bright shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p>
              En Chrome o Edge busca el ícono de{" "}
              <strong className="text-ink">Instalar</strong> al lado derecho de la
              barra de direcciones (o menú ⋮ →{" "}
              <strong className="text-ink">Instalar {identity.appName}</strong>).
            </p>
          </div>
        )}
      </div>
    </FinanceModalFrame>
  );
}

function StepRow({
  step,
  text,
}: {
  step: number;
  text: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-soft/45 p-3">
      <span
        aria-hidden="true"
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary-bright tabular-nums"
      >
        {step}
      </span>
      <span className="text-xs text-muted leading-relaxed pt-0.5">{text}</span>
    </li>
  );
}
