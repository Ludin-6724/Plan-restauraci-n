"use client";

import { ArrowRight, Camera, Mic, Pointer } from "lucide-react";
import { BackgroundPaths } from "@/components/ui/BackgroundPaths";
import { ColibriLogo } from "@/components/ui/ColibriLogo";
import { TRIAL_DURATION_DAYS } from "../../types";

const CAPTURE_MODES = [
  { id: "voice", icon: Mic, label: "Habla" },
  { id: "photo", icon: Camera, label: "Toma una foto" },
  { id: "tap", icon: Pointer, label: "Un toque" },
] as const;

export function HeroCadaCentavo({ onStartTrial }: { onStartTrial: () => void }) {
  return (
    <BackgroundPaths
      title="CADA CENTAVO CUENTA"
      className="min-h-[calc(100svh-3.5rem)] py-12 sm:py-16"
      titleClassName="text-[clamp(2.65rem,9.5vw,6rem)] font-semibold uppercase leading-[0.96] tracking-[-0.038em] text-balance"
      pathClassNames={["text-ink/18", "text-ink/10"]}
      header={
        <div className="mb-5 sm:mb-7 flex justify-center">
          <ColibriLogo
            variant="mark"
            size={108}
            priority
            alt="Colibrí Finanzas"
            className="h-24 w-24 sm:h-28 sm:w-28"
          />
        </div>
      }
    >
      {/* Soft canvas scrim keeps body copy legible where the paths cross it */}
      <div
        aria-hidden="true"
        className="colibri-hero-scrim pointer-events-none absolute inset-x-0 top-[34%] bottom-[-6%] -z-10"
      />

      <p className="mt-5 sm:mt-6 font-serif italic text-[1.75rem] sm:text-4xl lg:text-[2.65rem] leading-tight text-ink text-balance">
        Tu dinero bajo control.
      </p>

      <p className="mt-2 text-base sm:text-xl font-medium text-ink text-balance">
        Con solo hablar o tomar una foto.
      </p>

      <p className="mx-auto mt-3.5 max-w-[56ch] text-sm sm:text-base text-muted leading-relaxed text-pretty">
        Toma foto a un ticket, dicta tus pagos recurrentes o abona a una deuda en
        un toque.{" "}
        <span translate="no" className="text-ink font-medium">
          Colibrí
        </span>{" "}
        ordena tus tarjetas en <span translate="no">Q</span> y{" "}
        <span translate="no">US$</span>, inversiones e informes para que sepas
        cuánto te queda libre este mes.
      </p>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={onStartTrial}
          className="btn-primary min-h-12 !px-6 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>Empezar {TRIAL_DURATION_DAYS} días gratis</span>
          <ArrowRight size={15} aria-hidden="true" />
        </button>
        <a
          href="#que-puedes-hacer"
          className="btn-secondary min-h-12 !px-5 text-sm font-medium inline-flex items-center justify-center bg-canvas/85 backdrop-blur-xs"
        >
          Ver ejemplos en video
        </a>
      </div>

      <ul
        aria-label="Formas de registrar en Colibrí"
        className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs text-ink"
      >
        {CAPTURE_MODES.map(({ id, icon: Icon, label }) => (
          <li
            key={id}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas/90 px-3 py-1.5"
          >
            <Icon size={13} className="text-ink shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </li>
        ))}
      </ul>

      <p className="mt-5 text-xs text-subtle text-pretty">
        Sin tarjeta al iniciar · Sin claves bancarias · Después pagas con{" "}
        <a href="#precio" className="text-ink underline underline-offset-4 hover:text-muted">
          tarjeta mensual o transferencia local
        </a>
      </p>
    </BackgroundPaths>
  );
}
