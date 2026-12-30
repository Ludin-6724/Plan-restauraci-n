"use client";

import { ArrowRight, Camera, Check, Mic, Sparkles, X, Zap } from "lucide-react";
import type { GuidedOnboardingStep } from "@/features/finance/hooks/use-finance-overview";
import { ColibriMark } from "../ColibriMark";

export function FirstRealCaptureStep({
  mode,
  freeLiquidityFormatted,
  recommendedGuidedStep,
  onStartPhotoCapture,
  onStartVoiceCapture,
  onStartInstantQuery,
  onStartGuidedSetup,
  onFinish,
}: {
  mode: "prompt" | "celebration";
  freeLiquidityFormatted?: string | null;
  recommendedGuidedStep: GuidedOnboardingStep;
  onStartPhotoCapture: () => void;
  onStartVoiceCapture: () => void;
  onStartInstantQuery?: () => void;
  onStartGuidedSetup: (step: GuidedOnboardingStep) => void;
  onFinish: () => void;
}) {
  if (mode === "celebration") {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="colibri-first-capture-celebration-title"
        className="fixed inset-0 z-[80] flex items-center justify-center bg-scrim p-3 sm:p-6 backdrop-blur-xs"
      >
        <div className="w-full max-w-md rounded-2xl border border-line-strong bg-surface-raised p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-success-line bg-success-soft text-success">
              <Check size={18} aria-hidden="true" />
            </span>
            <button
              type="button"
              onClick={onFinish}
              aria-label="Cerrar bienvenida"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-1.5">
            <h2
              id="colibri-first-capture-celebration-title"
              className="text-lg font-semibold tracking-tight text-ink"
            >
              Primer registro guardado en tu panel.
            </h2>
            <p className="text-xs sm:text-sm text-muted leading-relaxed">
              Así de rápido funciona siempre.
              {freeLiquidityFormatted ? (
                <>
                  {" "}
                  Tu liquidez libre proyectada a 30 días ahora es{" "}
                  <strong className="font-mono text-ink tabular-nums">
                    {freeLiquidityFormatted}
                  </strong>
                  .
                </>
              ) : null}
            </p>
          </div>

          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => onStartGuidedSetup(recommendedGuidedStep)}
              className="btn-primary w-full min-h-11 px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <ColibriMark size={15} />
              <span>Configurar mi capital y tarjetas (2 min)</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onFinish}
              className="btn-secondary w-full min-h-10 px-4 text-xs font-semibold inline-flex items-center justify-center cursor-pointer"
            >
              Ir directo a mi panel
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="colibri-first-capture-title"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-scrim p-3 sm:p-6 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-line-strong bg-surface-raised p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-success-line bg-success-soft px-2.5 py-1 text-[11px] font-semibold text-success">
            <Sparkles size={12} aria-hidden="true" />
            <span>Cortesía de bienvenida · No gasta tu cuota</span>
          </span>
          <button
            type="button"
            onClick={onFinish}
            aria-label="Omitir primer registro"
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-1.5">
          <h2
            id="colibri-first-capture-title"
            className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-ink text-balance"
          >
            Estrena Colibrí en 10 segundos.
          </h2>
          <p className="text-xs sm:text-sm text-muted leading-relaxed">
            Envía una nota de voz como en WhatsApp (se transcribe en tu
            dispositivo incluso sin señal), toma foto a un recibo o prueba una
            consulta instantánea con 0 cuota IA.
          </p>
        </div>

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={onStartVoiceCapture}
            className="btn-primary w-full min-h-12 px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 text-left">
              <Mic size={16} aria-hidden="true" />
              <span>Enviar nota de voz como en WhatsApp</span>
            </span>
            <ArrowRight size={15} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onStartPhotoCapture}
            className="btn-secondary w-full min-h-12 px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 text-left">
              <Camera size={16} className="text-primary-bright" aria-hidden="true" />
              <span>Tomar foto a un recibo o captura bancaria</span>
            </span>
            <ArrowRight size={15} aria-hidden="true" />
          </button>

          {onStartInstantQuery && (
            <button
              type="button"
              onClick={onStartInstantQuery}
              className="btn-secondary w-full min-h-11 px-4 text-xs font-semibold inline-flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-left">
                <Zap size={15} className="text-success" aria-hidden="true" />
                <span>Probar consulta instantánea (0 cuota)</span>
              </span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-line pt-3 text-xs">
          <button
            type="button"
            onClick={() => onStartGuidedSetup(recommendedGuidedStep)}
            className="font-semibold text-ink hover:text-primary-bright underline cursor-pointer"
          >
            Configurar mis cuentas (2 min · 0 cuota)
          </button>
          <button
            type="button"
            onClick={onFinish}
            className="text-muted hover:text-ink transition cursor-pointer"
          >
            Lo haré después
          </button>
        </div>
      </div>
    </div>
  );
}
