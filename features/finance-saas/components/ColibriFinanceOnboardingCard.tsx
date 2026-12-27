"use client";

import { useSyncExternalStore } from "react";
import {
  BookOpen,
  Camera,
  Check,
  CreditCard,
  Mic,
  Wallet,
  X,
} from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import type { GuidedOnboardingStep } from "@/features/finance/hooks/use-finance-overview";
import { ColibriMark } from "./ColibriMark";

const DISMISS_KEY = "colibri-onboarding-dismissed:v1";
const DISMISS_EVENT = "colibri:onboarding-dismissed";

function subscribeDismissed(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", cb);
  window.addEventListener(DISMISS_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(DISMISS_EVENT, cb);
  };
}

function readDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

function readDismissedServer(): boolean {
  return false;
}

export function ColibriFinanceOnboardingCard({
  userName,
  hasLiquidAccount = false,
  hasObligation = false,
  hasTransaction = false,
  isEmptyWorkspace = false,
  onStartGuidedOnboarding,
  onStartVoiceCapture,
  onOpenScanner,
  onOpenNewAccount,
}: {
  userName?: string;
  hasLiquidAccount?: boolean;
  hasObligation?: boolean;
  hasTransaction?: boolean;
  isEmptyWorkspace?: boolean;
  onStartGuidedOnboarding: (step: GuidedOnboardingStep, voice?: boolean) => void;
  onStartVoiceCapture: () => void;
  onOpenScanner: () => void;
  onOpenNewAccount: () => void;
}) {
  const dismissed = useSyncExternalStore(
    subscribeDismissed,
    readDismissed,
    readDismissedServer
  );

  const nextGuidedStep: GuidedOnboardingStep = !hasLiquidAccount
    ? "liquid"
    : !hasObligation
      ? "card"
      : "obligations";

  const steps = [
    {
      id: "liquid",
      done: hasLiquidAccount,
      title: "Registra tu saldo disponible",
      detail: "Agrega tu cuenta bancaria principal o efectivo para calcular tu liquidez real.",
      cta: "Agregar cuenta",
      icon: Wallet,
      onClick: onOpenNewAccount,
    },
    {
      id: "cards",
      done: hasObligation,
      title: "Agrega tus tarjetas o sube una captura",
      detail: "Dile a Colibrí el banco, últimos 4 dígitos y deuda actual — o sube una captura bancaria.",
      cta: "Escanear captura",
      icon: Camera,
      onClick: onOpenScanner,
    },
    {
      id: "voice",
      done: hasTransaction,
      title: "Registra tu primer movimiento o gasto fijo",
      detail: "Dicta o escribe por ejemplo «Gasté Q45 en almuerzo» o «Pago Q3,000 de alquiler el día 1».",
      cta: "Dictar ahora",
      icon: Mic,
      onClick: onStartVoiceCapture,
    },
  ] as const;

  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length || (dismissed && !isEmptyWorkspace)) {
    return null;
  }

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
      window.dispatchEvent(new Event(DISMISS_EVENT));
    } catch {
      /* ignore */
    }
  };

  const guidedLabel = !hasLiquidAccount
    ? "Configurar guiado con Colibrí (2 min)"
    : !hasObligation
      ? "Agregar tarjetas con Colibrí"
      : "Completar configuración con Colibrí";

  return (
    <GlassCard className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-semibold tracking-tight text-ink text-balance">
            {userName
              ? `Bienvenido, ${userName}. Configura tu punto de partida.`
              : "Bienvenido a Colibrí Finanzas. Configura tu punto de partida."}
          </h2>
          <p className="text-xs sm:text-sm text-muted leading-relaxed">
            Deja que Colibrí te guíe paso a paso por chat o voz — te preguntará tu saldo, tarjetas (últimos 4 dígitos y deuda) y compromisos para dejar todo listo al instante.
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="rounded-full border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-semibold text-ink tabular-nums">
            {doneCount}/3
          </span>
          {!isEmptyWorkspace && (
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Ocultar guía de inicio"
              className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Primary Guided Setup Action Strip */}
      <div className="rounded-xl border border-line bg-surface-soft/55 p-3.5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-raised text-primary-bright">
            <ColibriMark size={17} />
          </span>
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-ink">
              Configuración asistida en conversación
            </p>
            <p className="text-xs text-muted">
              Sin formularios largos: responde 3 preguntas y Colibrí crea tus cuentas y tarjetas.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onStartGuidedOnboarding(nextGuidedStep, false)}
            className="btn-primary min-h-11 sm:min-h-9 px-4 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ColibriMark size={14} />
            <span>{guidedLabel}</span>
          </button>
          <button
            type="button"
            onClick={() => onStartGuidedOnboarding(nextGuidedStep, true)}
            aria-label="Iniciar configuración guiada por voz"
            className="btn-secondary min-h-11 sm:min-h-9 px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Mic size={13} aria-hidden="true" />
            <span>Por voz</span>
          </button>
          <button
            type="button"
            onClick={() => onStartGuidedOnboarding("guide", false)}
            className="btn-secondary min-h-11 sm:min-h-9 px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <BookOpen size={13} aria-hidden="true" />
            <span>Cómo usar Colibrí</span>
          </button>
        </div>
      </div>

      {/* Slim progress indicator */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-soft">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300"
          style={{ width: `${Math.max(8, Math.round((doneCount / steps.length) * 100))}%` }}
        />
      </div>

      {/* 3 focused manual / shortcut checklist rows */}
      <div className="divide-y divide-line rounded-xl border border-line bg-surface-raised overflow-hidden">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.id}
              className={`p-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${
                step.done ? "opacity-65" : ""
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <span
                  aria-hidden="true"
                  className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                    step.done
                      ? "border-success-line bg-success-soft text-success"
                      : "border-line bg-surface-soft text-muted"
                  }`}
                >
                  {step.done ? <Check size={15} /> : <Icon size={15} />}
                </span>
                <div className="min-w-0">
                  <p
                    className={`text-xs sm:text-sm font-semibold text-ink ${
                      step.done ? "line-through text-muted" : ""
                    }`}
                  >
                    {step.title}
                  </p>
                  <p className="text-xs text-muted leading-snug mt-0.5">
                    {step.detail}
                  </p>
                </div>
              </div>

              {!step.done && (
                <button
                  type="button"
                  onClick={step.onClick}
                  className="btn-secondary min-h-11 sm:min-h-9 px-3.5 text-xs font-semibold shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {step.id === "cards" ? (
                    <CreditCard size={13} aria-hidden="true" />
                  ) : (
                    <Icon size={13} aria-hidden="true" />
                  )}
                  <span>{step.cta}</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}
