"use client";

import { useSyncExternalStore } from "react";
import {
  CalendarDays,
  Camera,
  Check,
  CreditCard,
  Eye,
  Mic,
  Play,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import {
  openColibriForFinance,
  type GuidedOnboardingStep,
} from "@/features/finance/hooks/use-finance-overview";
import {
  openColibriHelpCenter,
  openColibriSetupWizard,
} from "../utils/tour-storage";
import { enableSamplePreview } from "../utils/sample-workspace";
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
  hasVisitedCalendar = false,
  isEmptyWorkspace = false,
  isTrialUser = false,
  onStartGuidedOnboarding,
  onStartVoiceCapture,
  onOpenScanner,
  onOpenNewAccount,
  onOpenCalendar,
  onOpenPlan,
}: {
  userName?: string;
  hasLiquidAccount?: boolean;
  hasObligation?: boolean;
  hasTransaction?: boolean;
  hasVisitedCalendar?: boolean;
  isEmptyWorkspace?: boolean;
  isTrialUser?: boolean;
  onStartGuidedOnboarding: (step: GuidedOnboardingStep, voice?: boolean) => void;
  onStartVoiceCapture: () => void;
  onOpenScanner: () => void;
  onOpenNewAccount: () => void;
  onOpenCalendar?: () => void;
  onOpenPlan?: () => void;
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
      title: "Registra tu capital disponible",
      detail:
        "Agrega tus cuentas bancarias o efectivo con su saldo actual al instante (0 cuota IA).",
      cta: "Configurar capital",
      secondaryCta: null,
      secondaryIcon: null,
      icon: Wallet,
      onClick: () => openColibriSetupWizard({ startStep: "liquid" }),
      onSecondaryClick: null,
    },
    {
      id: "cards",
      done: hasObligation,
      title: "Agrega 1 tarjeta, deuda o pago fijo",
      detail:
        "Escanea una captura bancaria o anota un pago mensual para calcular tu Libre a 30 días.",
      cta: "Agregar compromisos",
      secondaryCta: "Escanear",
      secondaryIcon: Camera,
      icon: CreditCard,
      onClick: () => openColibriSetupWizard({ startStep: "card" }),
      onSecondaryClick: onOpenScanner,
    },
    {
      id: "photo-or-voice",
      done: hasTransaction,
      title: "Prueba la magia IA: nota de voz como WhatsApp o foto",
      detail:
        "Envía una nota de voz (incluso sin señal) o toma foto a cualquier recibo (cortesía de bienvenida).",
      cta: "Tomar foto",
      secondaryCta: "Nota de voz",
      secondaryIcon: Mic,
      icon: Camera,
      onClick: () =>
        openColibriForFinance({ camera: true, onboardingCapture: true }),
      onSecondaryClick: onStartVoiceCapture,
    },
    {
      id: "calendar",
      done: hasVisitedCalendar,
      title: "Explora tu Calendario incluido y activa avisos",
      detail:
        "Mira tus citas personales, cortes de tarjeta y pagos proyectados en un solo calendario gratis (Push 24/7).",
      cta: "Abrir Calendario",
      secondaryCta: null,
      secondaryIcon: null,
      icon: CalendarDays,
      onClick: () => onOpenCalendar?.(),
      onSecondaryClick: null,
    },
  ] as const;

  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) {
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

  const handleRestore = () => {
    try {
      window.localStorage.removeItem(DISMISS_KEY);
      window.dispatchEvent(new Event(DISMISS_EVENT));
    } catch {
      /* ignore */
    }
  };

  if (dismissed) {
    if (!isEmptyWorkspace) return null;
    return (
      <div className="rounded-xl border border-line bg-surface-raised px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex items-center gap-2 min-w-0">
          <ColibriMark size={16} className="text-brand-accent shrink-0" />
          <span className="text-xs sm:text-sm font-semibold text-ink truncate">
            Continuar configuración inicial ({doneCount}/{steps.length})
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openColibriSetupWizard({ startStep: nextGuidedStep })}
            className="btn-primary min-h-11 sm:min-h-9 px-3.5 text-xs font-semibold cursor-pointer"
          >
            Configurar en 2 min
          </button>
          <button
            type="button"
            onClick={handleRestore}
            className="btn-secondary min-h-11 sm:min-h-9 px-3 text-xs font-semibold cursor-pointer"
          >
            Ver pasos
          </button>
        </div>
      </div>
    );
  }

  const guidedLabel = !hasLiquidAccount
    ? "Abrir guía de configuración (2 min · gratis)"
    : !hasObligation
      ? "Continuar guía: tarjetas y pagos fijos"
      : "Revisar mi guía de configuración";

  // Keep props available for caller API compatibility
  void onOpenNewAccount;
  void onStartGuidedOnboarding;

  return (
    <GlassCard className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-semibold tracking-tight text-ink text-balance">
            {userName
              ? `Bienvenido, ${userName}. Completa tu ruta de inicio.`
              : "Bienvenido a Colibrí Finanzas. Completa tu ruta de inicio."}
          </h2>
          <p className="text-xs sm:text-sm text-muted leading-relaxed">
            Cuatro pasos rápidos para ver tu dinero libre a 30 días, probar la
            magia IA de cortesía y estrenar tu Calendario incluido.
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="rounded-full border border-line bg-surface-soft px-2.5 py-1 text-xs font-semibold text-ink tabular-nums">
            {doneCount}/{steps.length}
          </span>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Ocultar guía de inicio"
            className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Primary Zero-Quota Setup Wizard Action Strip (focused 2-action bar, no wall of buttons) */}
      <div className="rounded-xl bg-surface-soft/55 p-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-raised text-brand-accent">
            <ColibriMark size={17} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">
              Guía interactiva paso a paso (sin gastar cuota IA)
            </p>
            <p className="text-xs text-muted">
              Elige tu banco, escribe tu saldo y mira tu capital real actualizarse al momento.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openColibriSetupWizard({ startStep: nextGuidedStep })}
            className="btn-primary min-h-11 sm:min-h-9 px-4 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ColibriMark size={14} />
            <span>{guidedLabel}</span>
          </button>
          {isEmptyWorkspace && (
            <button
              type="button"
              onClick={() => enableSamplePreview()}
              className="btn-secondary min-h-11 sm:min-h-9 px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Eye size={13} className="text-primary-bright" aria-hidden="true" />
              <span>Ver ejemplo interactivo</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openColibriHelpCenter()}
            className="btn-secondary min-h-11 sm:min-h-9 px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Play size={12} className="text-brand-accent" aria-hidden="true" />
            <span>Ver videos</span>
          </button>
        </div>
      </div>

      {/* Slim progress indicator */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-soft">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300"
          style={{
            width: `${Math.max(8, Math.round((doneCount / steps.length) * 100))}%`,
          }}
        />
      </div>

      {/* 4 focused activation checklist rows */}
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
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={step.onClick}
                    className="btn-secondary min-h-11 sm:min-h-9 px-3.5 text-xs font-semibold shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Icon size={13} aria-hidden="true" />
                    <span>{step.cta}</span>
                  </button>
                  {step.secondaryCta && step.onSecondaryClick && (() => {
                    const SecondaryIcon = step.secondaryIcon ?? Mic;
                    return (
                      <button
                        type="button"
                        onClick={step.onSecondaryClick}
                        className="btn-secondary min-h-11 sm:min-h-9 px-3 text-xs font-semibold shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <SecondaryIcon size={13} aria-hidden="true" />
                        <span>{step.secondaryCta}</span>
                      </button>
                    );
                  })()}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Gentle momentum note once 3 of 4 milestones are completed */}
      {doneCount >= 3 && isTrialUser && onOpenPlan && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success-line/70 bg-success-soft/45 px-3.5 py-2.5 text-xs">
          <span className="inline-flex items-center gap-2 text-ink font-medium">
            <ShieldCheck size={15} className="text-success shrink-0" aria-hidden="true" />
            <span>
              ¡Gran avance! Ya tienes casi todo tu panel configurado en Colibrí.
            </span>
          </span>
          <button
            type="button"
            onClick={onOpenPlan}
            className="font-semibold text-primary-bright hover:underline cursor-pointer"
          >
            Ver mi Plan Fundador →
          </button>
        </div>
      )}
    </GlassCard>
  );
}
