"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Mic,
  Pointer,
  X,
} from "lucide-react";
import type { OnboardingGoal } from "@/features/finance/types";
import { getFeatureShowcaseById } from "../../utils/feature-showcase";
import { ONBOARDING_GOAL_OPTIONS } from "../../utils/welcome-tour-steps";
import { ColibriFeatureVideo } from "../showcase/ColibriFeatureVideo";

const STORY_SLIDES = [
  {
    id: "photo" as const,
    featureId: "receipt-photo" as const,
    icon: Camera,
    badge: "Historia 1 de 3 · Con una foto",
    title: "Toma foto a un ticket y olvídate de llenar tablas",
    detail:
      "Fotografía cualquier recibo o captura bancaria. Colibrí extrae el comercio, la moneda (Q o US$) y descuenta el gasto de tu cuenta.",
  },
  {
    id: "voice" as const,
    featureId: "voice-recurring" as const,
    icon: Mic,
    badge: "Historia 2 de 3 · Con tu voz",
    title: "Dicta tus gastos del día o tus pagos fijos mensuales",
    detail:
      "Dile «Pago internet de Q295 cada día 10» y queda programado en tus compromisos para avisarte antes de cada cobro.",
  },
  {
    id: "tap" as const,
    featureId: "debt-payment" as const,
    icon: Pointer,
    badge: "Historia 3 de 3 · En un toque",
    title: "Abona a deudas, revisa inversiones y abre tus informes",
    detail:
      "Registra abonos («Le aboné Q500 a Juan»), mide cuánto rinden tus inversiones y mira cuánto pisto libre te queda este mes.",
  },
] as const;

const TOTAL_SCREENS = STORY_SLIDES.length + 1; // 3 stories + 1 goal selector

export function WelcomeStoryModal({
  mode = "quick",
  userName,
  initialGoal = "spending",
  onStartSetupWizard,
  onStartSpotlight,
  onSkipAll,
}: {
  mode?: "quick" | "full";
  userName?: string;
  initialGoal?: OnboardingGoal;
  onStartSetupWizard?: (goal: OnboardingGoal) => void;
  onStartSpotlight: (goal: OnboardingGoal) => void;
  onSkipAll: (goal: OnboardingGoal) => void;
}) {
  const [index, setIndex] = useState(mode === "quick" ? STORY_SLIDES.length : 0);
  const [selectedGoal, setSelectedGoal] = useState<OnboardingGoal>(initialGoal);
  const isQuickMode = mode === "quick" && Boolean(onStartSetupWizard);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onSkipAll(selectedGoal);
      } else if (e.key === "ArrowRight" && index < TOTAL_SCREENS - 1) {
        setIndex((i) => Math.min(TOTAL_SCREENS - 1, i + 1));
      } else if (e.key === "ArrowLeft" && index > 0) {
        setIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [index, onSkipAll, selectedGoal]);

  const isGoalScreen = index >= STORY_SLIDES.length;
  const activeSlide = !isGoalScreen ? STORY_SLIDES[index]! : null;
  const activeShowcase = activeSlide
    ? getFeatureShowcaseById(activeSlide.featureId)
    : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="colibri-welcome-story-title"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-scrim p-3 sm:p-6 backdrop-blur-xs"
    >
      <div className="relative flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface-raised max-h-[92dvh]">
        {/* Story progress segments + honest time estimate + always-visible Skip */}
        <div className="border-b border-line bg-surface px-4 pt-3.5 pb-3 space-y-2.5">
          {!isQuickMode && (
            <div
              aria-hidden="true"
              className="grid grid-cols-4 gap-1.5"
            >
              {Array.from({ length: TOTAL_SCREENS }).map((_, segIdx) => (
                <button
                  key={segIdx}
                  type="button"
                  tabIndex={-1}
                  onClick={() => setIndex(segIdx)}
                  className={`h-1.5 rounded-full transition-colors cursor-pointer ${
                    segIdx <= index ? "bg-primary" : "bg-line-strong/60"
                  }`}
                />
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-muted">
              {isQuickMode
                ? userName?.trim()
                  ? `Bienvenido, ${userName.trim()} · Toma 2 minutos · Gratis`
                  : "Bienvenido a Colibrí Finanzas · Toma 2 minutos · Gratis"
                : userName?.trim()
                  ? `Bienvenido, ${userName.trim()} · Toma 1 minuto`
                  : "Bienvenido a Colibrí Finanzas · Toma 1 minuto"}
            </span>
            <button
              type="button"
              onClick={() => onSkipAll(selectedGoal)}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
            >
              <span>{isQuickMode ? "Omitir" : "Saltar tour"}</span>
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {!isGoalScreen && activeSlide && activeShowcase ? (
            <div className="space-y-4">
              <ColibriFeatureVideo
                video={activeShowcase.video}
                title={activeSlide.title}
                mode={activeShowcase.mode}
                fallbackBadge={activeShowcase.previewBadge}
                fallbackPhrase={activeShowcase.examplePhrase}
                fallbackResult={activeShowcase.previewResult}
                compact
              />

              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-semibold text-ink">
                  <activeSlide.icon
                    size={12}
                    className="text-primary-bright shrink-0"
                    aria-hidden="true"
                  />
                  <span>{activeSlide.badge}</span>
                </div>

                <h2
                  id="colibri-welcome-story-title"
                  className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-ink text-balance"
                >
                  {activeSlide.title}
                </h2>

                <p className="text-xs sm:text-sm text-muted leading-relaxed">
                  {activeSlide.detail}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <h2
                  id="colibri-welcome-story-title"
                  className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-ink text-balance"
                >
                  {isQuickMode
                    ? "Configuremos tu punto de partida en 2 minutos"
                    : "¿Qué quieres lograr primero?"}
                </h2>
                <p className="text-xs sm:text-sm text-muted leading-relaxed">
                  {isQuickMode
                    ? "Elige tu prioridad y registra tus cuentas sin gastar tu cuota IA. Tus datos son 100% privados y nunca pedimos claves bancarias."
                    : "Adaptaremos tu recorrido de 6 pasos para mostrarte exactamente dónde está cada herramienta en tu pantalla."}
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
                      className={`w-full p-3.5 text-left flex items-start justify-between gap-3 transition cursor-pointer ${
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
            </div>
          )}
        </div>

        {/* Footer controls */}
        <div className="border-t border-line bg-surface px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          {isQuickMode ? (
            <>
              <button
                type="button"
                onClick={() => onStartSpotlight(selectedGoal)}
                className="min-h-11 sm:min-h-10 px-2 text-xs font-medium text-muted hover:text-ink transition cursor-pointer"
              >
                Ver tour visual
              </button>
              <button
                type="button"
                onClick={() => onStartSetupWizard!(selectedGoal)}
                className="btn-primary min-h-11 sm:min-h-10 px-4 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Configurar mis cuentas</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              {index > 0 ? (
                <button
                  type="button"
                  onClick={() => setIndex((i) => Math.max(0, i - 1))}
                  className="btn-secondary min-h-11 sm:min-h-10 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  <span>Anterior</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onSkipAll(selectedGoal)}
                  className="min-h-11 sm:min-h-10 px-2 text-xs font-medium text-muted hover:text-ink transition cursor-pointer"
                >
                  Explorar por mi cuenta
                </button>
              )}

              {!isGoalScreen ? (
                <button
                  type="button"
                  onClick={() => setIndex((i) => Math.min(TOTAL_SCREENS - 1, i + 1))}
                  className="btn-primary min-h-11 sm:min-h-10 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Siguiente</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onStartSpotlight(selectedGoal)}
                  className="btn-primary min-h-11 sm:min-h-10 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Mostrarme la pantalla (6 pasos)</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
