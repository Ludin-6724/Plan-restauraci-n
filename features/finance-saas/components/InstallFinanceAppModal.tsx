"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
} from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import type { PwaInstallGuidanceMode } from "@/lib/pwa/install-platform";

interface InstallFinanceAppModalProps {
  mode: PwaInstallGuidanceMode;
  canPromptNative: boolean;
  onTriggerNative: () => Promise<void> | void;
  onClose: () => void;
}

export function InstallFinanceAppModal({
  mode,
  canPromptNative,
  onTriggerNative,
  onClose,
}: InstallFinanceAppModalProps) {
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
      ? `${window.location.origin}/finanzas`
      : "https://finanzas-colibri.vercel.app/finanzas";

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

  const title =
    mode === "ios_safari" || mode === "ios_chrome" || mode === "ios_in_app_browser"
      ? "Instalar Finanzas en tu iPhone"
      : mode === "desktop_safari"
        ? "Instalar Finanzas en tu Mac"
        : "Instalar Colibrí Finanzas";

  const subtitle =
    mode === "ios_safari" || mode === "ios_chrome"
      ? "Apple requiere 3 toques desde el botón Compartir para crear el ícono directo en tu pantalla de inicio."
      : mode === "ios_in_app_browser" || mode === "android_in_app_browser"
        ? "Estás dentro de un navegador integrado (WhatsApp / redes). Ábrelo en tu navegador principal para instalar."
        : "Ábrela en 1 toque como app independiente, sin barras del navegador.";

  return (
    <FinanceModalFrame
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      maxWidthClass="max-w-md"
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary min-h-10 px-4 text-xs font-medium cursor-pointer"
          >
            Entendido
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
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
                WhatsApp, Instagram y Facebook bloquean la opción «Agregar a inicio»
                dentro de su visor interno.
              </p>
            </div>

            <ol className="space-y-2.5">
              <StepRow
                step={1}
                text={
                  <>
                    Toca el ícono de <strong className="text-ink">Safari</strong> (brújula)
                    en la esquina inferior derecha, o copia el enlace abajo y pégalo en Safari.
                  </>
                }
              />
              <StepRow
                step={2}
                text={
                  <>
                    Ya en Safari, toca{" "}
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

        {/* iOS Safari */}
        {mode === "ios_safari" && (
          <div className="space-y-3">
            <ol className="space-y-2.5">
              <StepRow
                step={1}
                text={
                  <>
                    Toca el botón{" "}
                    <span className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/12 px-1.5 py-0.5 font-semibold text-primary-bright">
                      <Share size={11} aria-hidden="true" /> Compartir
                    </span>{" "}
                    en la barra inferior de Safari.
                  </>
                }
              />
              <StepRow
                step={2}
                text={
                  <>
                    Desliza hacia abajo y elige{" "}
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
                    Toca <strong className="text-ink">Agregar</strong> arriba a la derecha.
                    Verás el ícono <strong className="text-ink">Finanzas</strong> listo en tu
                    pantalla de inicio.
                  </>
                }
              />
            </ol>
            <p className="rounded-xl border border-line bg-surface-soft/50 px-3 py-2 text-[11px] text-muted">
              Al abrirla desde el ícono funcionará a pantalla completa sin barras de Safari y
              podrás <strong className="text-ink">activar notificaciones push en tu iPhone</strong>{" "}
              para cortes de tarjeta y pagos.
            </p>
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
                    Desliza y selecciona{" "}
                    <span className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-raised px-1.5 py-0.5 font-semibold text-ink">
                      <PlusSquare size={11} aria-hidden="true" /> Agregar a pantalla de inicio
                    </span>
                    .
                  </>
                }
              />
              <StepRow
                step={3}
                text={
                  <>
                    Toca <strong className="text-ink">Agregar</strong>. Si no ves la opción,
                    copia el enlace y ábrelo en <strong className="text-ink">Safari</strong>.
                  </>
                }
              />
            </ol>
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="btn-secondary w-full min-h-10 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check size={13} aria-hidden="true" />
                  <span>Enlace copiado</span>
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
                    arriba a la derecha y elige <strong className="text-ink">Abrir en Chrome</strong>.
                  </>
                }
              />
              <StepRow
                step={2}
                text={
                  <>
                    En Chrome toca <strong className="text-ink">Instalar app</strong> para crear el
                    acceso directo en 1 toque.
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
                  <strong className="text-ink">Agregar a pantalla principal</strong> y confirma.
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
                  En la barra superior de Safari toca <strong className="text-ink">Archivo</strong>{" "}
                  → <strong className="text-ink">Agregar al Dock…</strong> (o el botón Compartir).
                </>
              }
            />
            <StepRow
              step={2}
              text={
                <>
                  Confirma en <strong className="text-ink">Agregar</strong> para tener{" "}
                  <strong className="text-ink">Finanzas</strong> como app en tu Dock.
                </>
              }
            />
          </ol>
        )}

        {/* Desktop Other Browsers */}
        {mode === "desktop_manual" && (
          <div className="rounded-xl border border-line bg-surface-soft/50 p-3 flex items-start gap-2.5 text-muted leading-relaxed">
            <Smartphone size={15} className="text-primary-bright shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              En Chrome o Edge busca el ícono de <strong className="text-ink">Instalar</strong> al
              lado derecho de la barra de direcciones (o menú ⋮ →{" "}
              <strong className="text-ink">Instalar Colibrí Finanzas</strong>).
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
