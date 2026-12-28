"use client";

import { ArrowRight } from "lucide-react";
import { useInView } from "../../hooks/use-in-view";
import { TRIAL_DURATION_DAYS } from "../../types";
import { ColibriFlightBird } from "./ColibriFlightBird";

export function FinalCtaBand({
  onStartTrial,
  onLogin,
}: {
  onStartTrial: () => void;
  onLogin: () => void;
}) {
  const { ref, inView } = useInView<HTMLElement>({ threshold: 0.2 });

  return (
    <section
      ref={ref}
      data-in-view={inView ? "true" : "false"}
      aria-labelledby="colibri-final-cta-heading"
      className="border-t border-line py-14 sm:py-20"
    >
      <div className="relative overflow-hidden rounded-2xl border border-line-strong bg-surface-1 px-5 py-10 sm:px-10 sm:py-12 text-center space-y-5">
        <div
          aria-hidden="true"
          className="colibri-iris-bar absolute inset-x-0 top-0 h-1"
        />
        <div
          aria-hidden="true"
          className="colibri-iris-halo pointer-events-none absolute inset-x-0 -top-20 mx-auto h-64 w-80 opacity-85"
        />

        <div className="relative z-10 flex justify-center">
          <div className="colibri-bird-float">
            <ColibriFlightBird size={62} />
          </div>
        </div>

        <div className="relative z-10 max-w-2xl mx-auto space-y-2.5">
          <h2
            id="colibri-final-cta-heading"
            className="text-2xl sm:text-3xl font-semibold leading-[1.12] tracking-[-0.025em] text-ink text-balance"
          >
            Empieza hoy. En 5 segundos registras tu primer gasto{" "}
            <span className="font-serif italic font-normal text-iris-emerald">
              con foto o voz.
            </span>
          </h2>
          <p className="text-sm sm:text-base text-muted leading-relaxed text-pretty max-w-[54ch] mx-auto">
            Entra con un tour guiado paso a paso. Después de tus{" "}
            {TRIAL_DURATION_DAYS} días gratis, pagas mes a mes con tarjeta
            automática o por transferencia bancaria local (BI, BAC, Banrural).
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onStartTrial}
            className="btn-primary min-h-12 !px-6 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Empezar {TRIAL_DURATION_DAYS} días gratis</span>
            <ArrowRight size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onLogin}
            className="btn-secondary min-h-12 !px-5 text-sm font-medium inline-flex items-center justify-center cursor-pointer"
          >
            Ya tengo cuenta
          </button>
        </div>

        <p className="relative z-10 text-xs text-subtle">
          Sin tarjeta al iniciar · Sin claves bancarias · Cancelas cuando quieras
        </p>
      </div>
    </section>
  );
}
