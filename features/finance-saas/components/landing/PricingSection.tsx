"use client";

import { useRef, useState } from "react";
import {
  Building2,
  CalendarDays,
  Check,
  CreditCard,
  Loader2,
  Mic,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { useInView } from "../../hooks/use-in-view";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  PLAN_AI_LIMITS,
  TRIAL_DURATION_DAYS,
} from "../../types";
import {
  buildColibriPaymentMethods,
  type LandingPaymentMethodId,
} from "../../utils/landing-content";
import { GoogleMark } from "../ColibriAuthModal";
import { CardInterestSavingsCalc } from "./CardInterestSavingsCalc";

export interface LandingPricingConfig {
  transferGtq: number;
  cardGtq: number;
  cardEnabled: boolean;
}

export const DEFAULT_LANDING_PRICING: LandingPricingConfig = {
  transferGtq: DEFAULT_FOUNDER_PRICE_GTQ,
  cardGtq: DEFAULT_FOUNDER_PRICE_GTQ,
  cardEnabled: true,
};

export function PricingSection({
  pricing = DEFAULT_LANDING_PRICING,
  googleBusy,
  onStartWithGoogle,
  onStartWithEmail,
}: {
  pricing?: LandingPricingConfig;
  googleBusy: boolean;
  onStartWithGoogle: () => void;
  onStartWithEmail: () => void;
}) {
  const [methodId, setMethodId] = useState<LandingPaymentMethodId>("card");
  const cardBtnRef = useRef<HTMLButtonElement | null>(null);
  const transferBtnRef = useRef<HTMLButtonElement | null>(null);

  const { ref: timelineRef, inView: timelineInView } = useInView<HTMLDivElement>({
    threshold: 0.05,
    once: true,
    initialInView: false,
  });

  const methods = buildColibriPaymentMethods({
    cardPriceGtq: pricing.cardGtq,
    transferPriceGtq: pricing.transferGtq,
  });
  const activeMethod = methods[methodId];

  const handleRadioKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next: LandingPaymentMethodId =
        methodId === "card" ? "transfer" : "card";
      setMethodId(next);
      if (next === "card") cardBtnRef.current?.focus();
      else transferBtnRef.current?.focus();
    }
  };

  return (
    <section
      id="precio"
      className="scroll-mt-20 border-t border-line py-14 sm:py-20 space-y-8"
    >
      <div className="max-w-2xl space-y-2.5">
        <h2 className="text-2xl sm:text-3xl font-semibold leading-[1.12] tracking-[-0.025em] text-ink text-balance">
          Empieza {TRIAL_DURATION_DAYS} días gratis. Después tú eliges: tarjeta
          mensual o transferencia bancaria.
        </h2>
        <p className="text-sm sm:text-base text-muted leading-relaxed text-pretty">
          Un solo interés por pago tardío de tarjeta en Guatemala cuesta entre{" "}
          <span translate="no" className="font-mono text-ink tabular-nums">
            Q150
          </span>{" "}
          y{" "}
          <span translate="no" className="font-mono text-ink tabular-nums">
            Q350
          </span>
          . Con Colibrí pruebas todo sin poner tarjeta y al día{" "}
          {TRIAL_DURATION_DAYS} pagas como te quede más cómodo.
        </p>
      </div>

      {/* Honest Interactive Card Interest Savings Calculator */}
      <CardInterestSavingsCalc planPriceGtq={activeMethod.priceGtq} />

      {/* Unified Plan Fundador Architectural Container (zero nested card elevation) */}
      <div className="rounded-2xl border border-line-strong bg-surface-1 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-line">
          {/* Left 7 cols: Method Switcher + Step-by-step Payment Flow + Trial Timeline */}
          <div
            id="pricing-switcher-column"
            className="scroll-mt-20 lg:col-span-7 p-5 sm:p-7 space-y-6"
          >
            {/* Segmented Payment Method Selector with Sliding Indicator */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-muted">
                  Selecciona cómo prefieres pagar después de tu prueba:
                </p>
                {/* Persistent badge pill shell (opacity: 1 always) with linear 150ms text crossfade */}
                <div className="inline-grid items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold text-ink colibri-mono-pill">
                  {(["card", "transfer"] as const).map((key) => {
                    const isSelected = methodId === key;
                    return (
                      <span
                        key={key}
                        aria-hidden={!isSelected}
                        className={`col-start-1 row-start-1 text-center transition-opacity duration-150 ease-linear ${
                          isSelected
                            ? "opacity-100"
                            : "opacity-0 pointer-events-none select-none"
                        }`}
                      >
                        {methods[key].badge}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div
                role="radiogroup"
                aria-label="Método de pago mensual"
                onKeyDown={handleRadioKeyDown}
                className="relative grid grid-cols-2 rounded-xl border border-line bg-canvas p-1"
              >
                {/* Sliding background thumb (replaced by stationary button state in reduced-motion) */}
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg border border-line-strong bg-surface-raised transition-transform duration-200 ease-out motion-reduce:hidden ${
                    methodId === "transfer" ? "translate-x-full" : "translate-x-0"
                  }`}
                />

                <button
                  ref={cardBtnRef}
                  id="pricing-tab-card"
                  type="button"
                  role="radio"
                  aria-checked={methodId === "card"}
                  tabIndex={methodId === "card" ? 0 : -1}
                  onClick={() => setMethodId("card")}
                  className={`group relative z-10 min-h-11 rounded-lg px-3 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer ${
                    methodId === "card"
                      ? "text-ink motion-reduce:border motion-reduce:border-line-strong motion-reduce:bg-surface-raised"
                      : "text-muted hover:text-ink motion-reduce:border motion-reduce:border-transparent"
                  }`}
                >
                  <CreditCard
                    size={15}
                    className={`shrink-0 transition-colors duration-150 ${
                      methodId === "card"
                        ? "text-ink"
                        : "text-muted group-hover:text-ink"
                    }`}
                    aria-hidden="true"
                  />
                  <span>{methods.card.tabLabel}</span>
                </button>

                <button
                  ref={transferBtnRef}
                  id="pricing-tab-transfer"
                  type="button"
                  role="radio"
                  aria-checked={methodId === "transfer"}
                  tabIndex={methodId === "transfer" ? 0 : -1}
                  onClick={() => setMethodId("transfer")}
                  className={`group relative z-10 min-h-11 rounded-lg px-3 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer ${
                    methodId === "transfer"
                      ? "text-ink motion-reduce:border motion-reduce:border-line-strong motion-reduce:bg-surface-raised"
                      : "text-muted hover:text-ink motion-reduce:border motion-reduce:border-transparent"
                  }`}
                >
                  <Building2
                    size={15}
                    className={`shrink-0 transition-colors duration-150 ${
                      methodId === "transfer"
                        ? "text-ink"
                        : "text-muted group-hover:text-ink"
                    }`}
                    aria-hidden="true"
                  />
                  <span>{methods.transfer.tabLabel}</span>
                </button>
              </div>
            </div>

            {/* Persistent inner chrome (stationary divider + 1/2/3 badges) with 150ms linear slot crossfade */}
            <div
              id="pricing-method-panel"
              aria-live="polite"
              className="space-y-3.5"
            >
              <div className="grid">
                {(["card", "transfer"] as const).map((key) => {
                  const option = methods[key];
                  const isSelected = methodId === key;
                  return (
                    <div
                      key={key}
                      aria-hidden={!isSelected}
                      inert={!isSelected || undefined}
                      className={`col-start-1 row-start-1 space-y-1 transition-opacity duration-150 ease-linear ${
                        isSelected
                          ? "opacity-100"
                          : "opacity-0 pointer-events-none select-none"
                      }`}
                    >
                      <h3 className="text-base sm:text-lg font-semibold text-ink">
                        {option.headline}
                      </h3>
                      <p className="text-xs sm:text-sm text-muted leading-relaxed">
                        {option.summary}
                      </p>
                    </div>
                  );
                })}
              </div>

              <ol className="space-y-2.5 border-t border-line pt-3.5 text-xs sm:text-[13px] text-ink">
                {[0, 1, 2].map((idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface font-mono text-[11px] font-bold text-ink tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="grid flex-1">
                      {(["card", "transfer"] as const).map((key) => {
                        const isSelected = methodId === key;
                        return (
                          <span
                            key={key}
                            aria-hidden={!isSelected}
                            className={`col-start-1 row-start-1 leading-snug transition-opacity duration-150 ease-linear ${
                              isSelected
                                ? "opacity-100"
                                : "opacity-0 pointer-events-none select-none"
                            }`}
                          >
                            {methods[key].steps[idx]}
                          </span>
                        );
                      })}
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            {/* 14-Day Trial Timeline */}
            <div
              ref={timelineRef}
              data-in-view={timelineInView ? "true" : "false"}
              className="border-t border-line pt-5 space-y-2.5"
            >
              <p className="text-xs font-semibold text-ink">
                Así funcionan tus primeros {TRIAL_DURATION_DAYS} días:
              </p>

              <div
                aria-hidden="true"
                className="h-1.5 w-full overflow-hidden rounded-full bg-surface-soft"
              >
                <div className="colibri-timeline-fill bg-success h-full w-full rounded-full" />
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px] leading-snug">
                <div>
                  <strong className="block font-mono text-ink tabular-nums">
                    Hoy · Día 1
                  </strong>
                  <span className="text-muted">
                    Entras gratis sin poner tarjeta
                  </span>
                </div>
                <div>
                  <strong className="block font-mono text-ink tabular-nums">
                    Día 1 al {TRIAL_DURATION_DAYS}
                  </strong>
                  <span className="text-muted">
                    {PLAN_AI_LIMITS.trial.chat} chats, {PLAN_AI_LIMITS.trial.ocr}{" "}
                    OCR y {PLAN_AI_LIMITS.trial.coach} planes IA
                  </span>
                </div>
                <div>
                  <strong className="block font-mono text-ink tabular-nums">
                    Día {TRIAL_DURATION_DAYS}+
                  </strong>
                  <span className="text-muted">
                    Eliges tarjeta o transferencia
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right 5 cols: Plan Fundador Price Summary, Entitlements & Immediate Start CTAs */}
          <div className="lg:col-span-5 p-5 sm:p-7 bg-surface flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-2 border-b border-line pb-4">
                <div>
                  <p className="text-base font-semibold text-ink">
                    Plan Fundador
                  </p>
                  <p className="text-xs text-muted">
                    {methodId === "card"
                      ? "Tarjeta Visa / Mastercard mensual"
                      : "Transferencia BI, BAC o Banrural"}
                  </p>
                </div>
                <p
                  translate="no"
                  className="font-mono text-3xl font-bold text-ink tabular-nums tracking-tight"
                >
                  Q{activeMethod.priceGtq}
                  <span className="text-xs font-sans font-normal text-muted">
                    /mes
                  </span>
                </p>
              </div>

              <ul className="space-y-2.5 text-xs sm:text-[13px] text-ink">
                <li className="flex items-start gap-2">
                  <Check
                    size={15}
                    className="text-success shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>{PLAN_AI_LIMITS.paid.chat}</strong> registros por
                    foto, voz o chat IA al mes
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check
                    size={15}
                    className="text-success shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>{PLAN_AI_LIMITS.paid.ocr}</strong> lecturas OCR de
                    estados de cuenta (Q y US$)
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check
                    size={15}
                    className="text-success shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>{PLAN_AI_LIMITS.paid.coach}</strong> diagnósticos de
                    Plan IA (deudas y reparto)
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Mic
                    size={15}
                    className="text-success shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    Notas de voz estilo WhatsApp (funciona offline) + consultas
                    rápidas en <strong>0 cuota IA</strong>
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CalendarDays
                    size={15}
                    className="text-success shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    Calendario de pagos y citas incluido gratis con avisos Push
                    24/7
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check
                    size={15}
                    className="text-success shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    Cuentas a color, Pagos fijos sin duplicar, inversiones e
                    informes ilimitados
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Smartphone
                    size={15}
                    className="text-success shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    App instalable en Android y iPhone + tour interactivo
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck
                    size={15}
                    className="text-success shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>Sin contratos · Cambia de método o cancela en 1 clic</span>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={googleBusy}
                aria-busy={googleBusy}
                onClick={onStartWithGoogle}
                className="btn-primary w-full min-h-12 px-5 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {googleBusy ? (
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                ) : (
                  <GoogleMark />
                )}
                <span>
                  {googleBusy
                    ? "Conectando con Google…"
                    : `Empezar ${TRIAL_DURATION_DAYS} días gratis con Google`}
                </span>
              </button>

              <button
                type="button"
                onClick={onStartWithEmail}
                className="btn-secondary w-full min-h-11 px-4 text-xs font-semibold inline-flex items-center justify-center cursor-pointer"
              >
                Empezar gratis con mi correo electrónico
              </button>

              <p className="text-center text-[11px] text-subtle">
                No te pediremos tarjeta ni boleta hoy para iniciar tu prueba.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
