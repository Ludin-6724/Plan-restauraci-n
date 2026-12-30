"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  Compass,
  CreditCard,
  Mic,
  ShieldCheck,
  TrendingUp,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import type { OnboardingGoal } from "@/features/finance/types";
import { ONBOARDING_GOAL_OPTIONS } from "../../utils/welcome-tour-steps";

const TOTAL_STEPS = 2;

interface GoalHighlightCard {
  badge: string;
  title: string;
  detail: string;
  exampleIn: string;
  exampleOut: string;
  icon: typeof Wallet;
}

const GOAL_HIGHLIGHT_MAP: Record<OnboardingGoal, GoalHighlightCard> = {
  spending: {
    badge: "Inicio + Pagos fijos",
    title: "Capital actual, Disponible hoy y Pagos fijos por estado",
    detail:
      "Cruza tus cuentas favoritas (con color propio) contra tarjetas y gastos fijos agrupados en Vencidos, Próximos y Pagados para ver tu Libre a 30 días y cuánto puedes gastar hoy.",
    exampleIn: "«Pago internet Q295 cada día 10»",
    exampleOut: "→ Queda en Pagos fijos y te avisa antes de vencer",
    icon: Wallet,
  },
  debt: {
    badge: "Tarjetas Q/US$ + Plan IA",
    title: "Tarjetas bimoneda, Deudas separadas y Plan Avalancha",
    detail:
      "Escanea una captura de tu banca para leer saldos en Q y US$, corte y pago mínimo. Separa lo que debes de «Por cobrar» y compara Avalancha vs. Bola de nieve.",
    exampleIn: "«Le aboné Q500 a mi deuda desde BI»",
    exampleOut: "→ Descuenta tu cuenta y actualiza la deuda en 1 paso",
    icon: CreditCard,
  },
  grow: {
    badge: "Cuentas + Inversiones",
    title: "Cuentas favoritas con color e Inversiones aparte",
    detail:
      "Organiza bancos y tarjetas a tu gusto, monitorea tu Libre a 30 días y registra aportes y rendimientos de tu capital productivo sin mezclarlos con gastos diarios.",
    exampleIn: "«Aporté Q1,000 a mi fondo de inversión»",
    exampleOut: "→ Suma a tu patrimonio neto y registra tu avance",
    icon: TrendingUp,
  },
  explore: {
    badge: "Todo conectado en vivo",
    title: "Inicio en vivo, Disponible hoy y Cuentas con colores",
    detail:
      "Tu Capital actual, Libre a 30 días, cupo Disponible hoy, cuentas favoritas personalizables, escáner OCR de tarjetas Q/US$, Pagos fijos por estado y Plan IA en un mismo lugar.",
    exampleIn: "Capital actual − pagos de los próximos 30 días",
    exampleOut: "→ Tu Libre a 30 días y cupo diario siempre al día",
    icon: Compass,
  },
};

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
  const titleRef = useRef<HTMLHeadingElement>(null);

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
      // Move initial focus to the heading instead of the top progress-bar button
      window.requestAnimationFrame(() => {
        titleRef.current?.focus({ preventScroll: true });
      });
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

  const greetingName = userName?.trim() || "";
  const goalHighlight = GOAL_HIGHLIGHT_MAP[selectedGoal];
  const GoalHighlightIcon = goalHighlight.icon;

  const headerProgressText =
    step === 0
      ? greetingName
        ? `Hola, ${greetingName} · Paso 1 de ${TOTAL_STEPS}`
        : `Colibrí Finanzas · Paso 1 de ${TOTAL_STEPS}`
      : `Tu ruta personalizada · Paso 2 de ${TOTAL_STEPS}`;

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
        {/* Progress bar (>= 44px touch wrappers) + concise step header + always-visible Skip */}
        <div className="border-b border-line bg-surface px-4 pt-1 pb-2.5 space-y-1">
          <div
            className="grid grid-cols-2 gap-1.5"
            role="group"
            aria-label="Pasos de bienvenida"
          >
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
                  ref={titleRef}
                  tabIndex={-1}
                  id="colibri-welcome-story-title"
                  className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-ink text-balance outline-none"
                >
                  ¿Qué quieres resolver primero con Colibrí?
                </h2>
                <p className="text-xs sm:text-sm text-muted leading-relaxed">
                  Elige tu prioridad y en 45 segundos recorrerás tu app real en
                  vivo para aprovecharla desde el primer minuto.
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

          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <h2
                    ref={titleRef}
                    tabIndex={-1}
                    id="colibri-welcome-story-title"
                    className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-ink text-balance outline-none"
                  >
                    Así sacas el máximo partido a Colibrí
                  </h2>
                  <p className="text-xs sm:text-sm text-muted leading-relaxed">
                    Tres pilares reales listos para usar hoy sin aprender menús
                    complicados:
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(0)}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-[11px] font-semibold text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
                >
                  <ArrowLeft size={12} aria-hidden="true" />
                  <span>Meta</span>
                </button>
              </div>

              <div className="divide-y divide-line rounded-xl border border-line bg-surface overflow-hidden">
                {/* Pillar 1: WhatsApp-style Colibri Chat */}
                <div className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary-bright">
                        <Mic size={15} aria-hidden="true" />
                      </span>
                      <p className="text-xs sm:text-sm font-semibold text-ink">
                        Colibrí Chat: notas de voz como WhatsApp y fotos
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
                      <Zap size={10} aria-hidden="true" />
                      0 cuota + Offline
                    </span>
                  </div>
                  <p className="text-xs text-muted leading-relaxed">
                    Mantén el micrófono para enviar notas de voz (se transcriben
                    en tu dispositivo incluso sin señal), sube fotos de tickets
                    o banca Q/US$, busca en tu historial (⌘F) y guarda tus
                    preferencias en Memoria.
                  </p>
                  <div className="rounded-lg border border-line bg-surface-soft/60 px-2.5 py-1.5 font-mono text-[11px] tabular-nums space-y-0.5 leading-snug">
                    <p className="text-muted break-words">
                      «¿Qué tarjeta o pago vence pronto?»
                    </p>
                    <p className="font-semibold text-success break-words">
                      → Respuesta instantánea en vivo · 0 cuota IA
                    </p>
                  </div>
                </div>

                {/* Pillar 2: Tailored to user's selected goal */}
                <div className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-soft text-primary-bright">
                        <GoalHighlightIcon size={15} aria-hidden="true" />
                      </span>
                      <p className="text-xs sm:text-sm font-semibold text-ink">
                        {goalHighlight.title}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-semibold text-ink">
                      {goalHighlight.badge}
                    </span>
                  </div>
                  <p className="text-xs text-muted leading-relaxed">
                    {goalHighlight.detail}
                  </p>
                  <div className="rounded-lg border border-line bg-surface-soft/60 px-2.5 py-1.5 font-mono text-[11px] tabular-nums space-y-0.5 leading-snug">
                    <p className="text-muted break-words">
                      {goalHighlight.exampleIn}
                    </p>
                    <p className="font-semibold text-success break-words">
                      {goalHighlight.exampleOut}
                    </p>
                  </div>
                </div>

                {/* Pillar 3: Free Calendar + Push 24/7 */}
                <div className="p-3.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-success-line bg-success-soft text-success">
                        <CalendarDays size={15} aria-hidden="true" />
                      </span>
                      <p className="text-xs sm:text-sm font-semibold text-ink">
                        Calendario de pagos y citas incluido gratis
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
                      <Bell size={10} aria-hidden="true" />
                      Push 24/7
                    </span>
                  </div>
                  <p className="text-xs text-muted leading-relaxed">
                    Une fechas de corte, pagos fijos, cobros y citas personales
                    con avisos Push 24/7 sin gastar tu cuota IA.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer controls */}
        <div className="border-t border-line bg-surface px-4 py-3">
          {step === 0 ? (
            <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={() => onSkipAll(selectedGoal)}
                className="min-h-11 sm:min-h-10 px-2 text-xs font-medium text-muted hover:text-ink transition text-center sm:text-left cursor-pointer"
              >
                Explorar por mi cuenta
              </button>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="btn-primary w-full sm:w-auto min-h-11 sm:min-h-10 px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Ver cómo aprovecharlo (15s)</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={() => {
                  if (onStartSetupWizard) {
                    onStartSetupWizard(selectedGoal);
                  } else {
                    onStartSpotlight(selectedGoal);
                  }
                }}
                className="btn-secondary min-h-11 sm:min-h-10 px-3.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Configurar cuentas (2 min · 0 cuota)</span>
              </button>
              <button
                type="button"
                onClick={() => onStartSpotlight(selectedGoal)}
                className="btn-primary min-h-11 sm:min-h-10 px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Recorrer la app en vivo (5 pasos)</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
