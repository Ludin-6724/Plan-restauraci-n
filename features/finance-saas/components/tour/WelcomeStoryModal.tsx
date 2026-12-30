"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  CalendarDays,
  Camera,
  Check,
  Gift,
  Mic,
  Pointer,
  ShieldCheck,
  X,
} from "lucide-react";
import type { OnboardingGoal } from "@/features/finance/types";
import {
  getFeatureShowcaseById,
  getWelcomeDemoIdsForGoal,
  type CaptureMode,
} from "../../utils/feature-showcase";
import { ONBOARDING_GOAL_OPTIONS } from "../../utils/welcome-tour-steps";
import { ColibriFeatureVideo } from "../showcase/ColibriFeatureVideo";

const TOTAL_STEPS = 4;

const CALENDAR_GIFT_EXAMPLES = [
  {
    id: "card-due",
    dayLabel: "Día 10",
    title: "Pago de contado · Tarjeta BI •••• 3383",
    detail: "Proyectado automáticamente desde tu tarjeta",
    amount: "−Q2,480.00",
    tone: "text-warning",
  },
  {
    id: "personal-event",
    dayLabel: "Mar 10:00",
    title: "Cita con contador · Revisar impuestos",
    detail: "Recordatorio Push 1 hora antes · 0 cuota IA",
    amount: "Evento personal",
    tone: "text-primary-bright",
  },
  {
    id: "receivable",
    dayLabel: "Día 15",
    title: "Cobro esperado · Cliente mensual",
    detail: "Se marca cobrado y suma a tu banco en 1 toque",
    amount: "+Q1,200.00",
    tone: "text-success",
  },
] as const;

function DemoModeTag({ mode, label }: { mode: CaptureMode; label: string }) {
  const Icon = mode === "photo" ? Camera : mode === "voice" ? Mic : Pointer;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-soft px-2.5 py-0.5 text-[11px] font-semibold text-ink">
      <Icon size={12} className="text-primary-bright shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function WelcomeStoryModal({
  userName,
  initialGoal = "spending",
  onStartSetupWizard,
  onStartSpotlight,
  onSkipAll,
}: {
  userName?: string;
  initialGoal?: OnboardingGoal;
  onStartSetupWizard?: (goal: OnboardingGoal) => void;
  onStartSpotlight: (goal: OnboardingGoal) => void;
  onSkipAll: (goal: OnboardingGoal) => void;
}) {
  const [step, setStep] = useState(0);
  const [selectedGoal, setSelectedGoal] = useState<OnboardingGoal>(initialGoal);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (dialog && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute("open", "");
      }
    }
    return () => {
      if (dialog?.open) {
        try {
          dialog.close();
        } catch {
          /* ignore already closed */
        }
      }
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" && step < TOTAL_STEPS - 1) {
        setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1));
      } else if (e.key === "ArrowLeft" && step > 0) {
        setStep((s) => Math.max(0, s - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [step]);

  const demoIds = getWelcomeDemoIdsForGoal(selectedGoal);
  const activeDemo =
    step === 1
      ? getFeatureShowcaseById(demoIds[0])
      : step === 2
        ? getFeatureShowcaseById(demoIds[1])
        : null;

  const greetingName = userName?.trim() || "";
  const headerProgressText =
    step === 0
      ? greetingName
        ? `Hola, ${greetingName} · Paso 1 de ${TOTAL_STEPS}`
        : `Colibrí Finanzas · Paso 1 de ${TOTAL_STEPS}`
      : step === 1
        ? `Demo real 1 de 2 · ${activeDemo?.video.durationSec ?? 12}s`
        : step === 2
          ? `Demo real 2 de 2 · ${activeDemo?.video.durationSec ?? 12}s`
          : `Paso ${TOTAL_STEPS} de ${TOTAL_STEPS} · Regalo incluido`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="colibri-welcome-story-title"
      onCancel={(e) => {
        e.preventDefault();
        onSkipAll(selectedGoal);
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onSkipAll(selectedGoal);
        }
      }}
      className="fixed inset-0 m-0 h-[100dvh] w-[100vw] max-h-none max-w-none bg-transparent p-3 sm:p-6 text-ink backdrop:bg-scrim open:flex items-center justify-center [&:not([open])]:hidden"
    >
      <div className="relative flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface-raised max-h-[92dvh] shadow-2xl">
        {/* Progress bar (>= 44px touch wrappers) + honest step label + always-visible Skip */}
        <div className="border-b border-line bg-surface px-4 pt-1 pb-2.5 space-y-1">
          <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Pasos de bienvenida">
            {Array.from({ length: TOTAL_STEPS }).map((_, segIdx) => (
              <button
                key={segIdx}
                type="button"
                aria-label={`Ir al paso ${segIdx + 1} de ${TOTAL_STEPS}`}
                aria-current={segIdx === step ? "step" : undefined}
                onClick={() => setStep(segIdx)}
                className="flex min-h-11 items-center cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-full rounded-full transition-colors ${
                    segIdx <= step ? "bg-primary" : "bg-line-strong/60"
                  }`}
                />
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-muted tabular-nums">
              {headerProgressText}
            </span>
            <button
              type="button"
              onClick={() => onSkipAll(selectedGoal)}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
            >
              <span>Saltar</span>
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {step === 0 && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <h2
                  id="colibri-welcome-story-title"
                  className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-ink text-balance"
                >
                  ¿Qué quieres resolver primero con Colibrí?
                </h2>
                <p className="text-xs sm:text-sm text-muted leading-relaxed">
                  Elige tu meta y en 45 segundos te mostraremos en video real
                  cómo funciona para tu caso antes de ordenar tus cuentas.
                </p>
              </div>

              <div
                role="radiogroup"
                aria-label="Objetivo principal"
                className="divide-y divide-line rounded-xl border border-line bg-surface overflow-hidden"
              >
                {ONBOARDING_GOAL_OPTIONS.map((option) => {
                  const active = selectedGoal === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setSelectedGoal(option.id)}
                      className={`w-full min-h-14 p-3.5 text-left flex items-start justify-between gap-3 transition cursor-pointer ${
                        active ? "bg-primary/10" : "hover:bg-hover"
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs sm:text-sm font-semibold text-ink">
                          {option.label}
                        </p>
                        <p className="text-xs text-muted leading-snug">
                          {option.description}
                        </p>
                      </div>
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                          active
                            ? "border-primary bg-primary text-on-primary"
                            : "border-line-strong bg-surface-soft"
                        }`}
                      >
                        {active && <Check size={12} />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-line bg-surface-soft/55 px-3 py-2.5 text-xs text-muted">
                <ShieldCheck
                  size={15}
                  className="text-success shrink-0"
                  aria-hidden="true"
                />
                <span>
                  14 días gratis sin tarjeta · Datos 100% privados · Nunca
                  pedimos claves bancarias.
                </span>
              </div>
            </div>
          )}

          {(step === 1 || step === 2) && activeDemo && (
            <div className="space-y-4">
              <ColibriFeatureVideo
                key={activeDemo.id}
                video={activeDemo.video}
                title={activeDemo.title}
                mode={activeDemo.mode}
                fallbackBadge={activeDemo.previewBadge}
                fallbackPhrase={activeDemo.examplePhrase}
                fallbackResult={activeDemo.previewResult}
                compact
              />

              <div className="space-y-2">
                <h2
                  id="colibri-welcome-story-title"
                  className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-ink text-balance"
                >
                  {activeDemo.title}
                </h2>
                <p className="text-xs sm:text-sm text-muted leading-relaxed">
                  {activeDemo.outcome}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2.5">
                  <div className="min-w-0 font-mono text-[11px] tabular-nums space-y-0.5">
                    <p className="text-muted truncate">
                      {activeDemo.examplePhrase}
                    </p>
                    <p className="font-semibold text-success truncate">
                      {activeDemo.previewResult}
                    </p>
                  </div>
                  <DemoModeTag
                    mode={activeDemo.mode}
                    label={activeDemo.modeLabel}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-success-line bg-success-soft text-success">
                  <Gift size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <h2
                    id="colibri-welcome-story-title"
                    className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-ink text-balance"
                  >
                    Tu Calendario de eventos y pagos viene incluido gratis
                  </h2>
                  <p className="text-xs sm:text-sm text-muted leading-relaxed">
                    Además de ordenar tus finanzas, incluimos tu agenda completa
                    con fechas de corte, cobros, citas personales y avisos Push
                    24/7 sin gastar cuota IA.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-line bg-surface overflow-hidden">
                <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-soft/55 px-3.5 py-2 text-[11px] font-semibold text-ink">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays
                      size={13}
                      className="text-primary-bright"
                      aria-hidden="true"
                    />
                    <span>Vista de ejemplo · Agenda y pagos unidos</span>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
                    <Bell size={10} aria-hidden="true" />
                    Push 24/7
                  </span>
                </div>
                <ul className="divide-y divide-line">
                  {CALENDAR_GIFT_EXAMPLES.map((row) => (
                    <li
                      key={row.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-semibold text-ink truncate">
                          {row.title}
                        </p>
                        <p className="text-[11px] text-muted truncate">
                          {row.dayLabel} · {row.detail}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[11px] font-semibold tabular-nums ${row.tone}`}
                      >
                        {row.amount}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <p className="text-xs text-muted leading-relaxed">
                Ahora configura tus cuentas reales en 2 minutos (0 cuota IA)
                para ver tu <strong className="text-ink">Libre a 30 días</strong>{" "}
                y estrenar tu primer registro mágico con foto o voz de cortesía.
              </p>
            </div>
          )}
        </div>

        {/* Footer controls */}
        <div className="border-t border-line bg-surface px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          {step === 0 ? (
            <>
              <button
                type="button"
                onClick={() => onSkipAll(selectedGoal)}
                className="min-h-11 sm:min-h-10 px-2 text-xs font-medium text-muted hover:text-ink transition cursor-pointer"
              >
                Explorar por mi cuenta
              </button>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="btn-primary min-h-11 sm:min-h-10 px-4 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Ver cómo funciona (30s)</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </>
          ) : step < TOTAL_STEPS - 1 ? (
            <>
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="btn-secondary min-h-11 sm:min-h-10 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft size={14} aria-hidden="true" />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))}
                className="btn-primary min-h-11 sm:min-h-10 px-4 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>
                  {step === 1
                    ? "Ver segunda demo"
                    : "Ver regalo incluido"}
                </span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </>
          ) : (
            <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={() => onStartSpotlight(selectedGoal)}
                className="btn-secondary min-h-11 sm:min-h-10 px-3.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Recorrer pantalla primero (45s)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onStartSetupWizard) {
                    onStartSetupWizard(selectedGoal);
                  } else {
                    onStartSpotlight(selectedGoal);
                  }
                }}
                className="btn-primary min-h-11 sm:min-h-10 px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Configurar mis cuentas (2 min · gratis)</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
