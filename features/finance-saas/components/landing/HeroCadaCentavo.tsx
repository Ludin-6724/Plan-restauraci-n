"use client";

import { ArrowRight, Camera, Mic, Pointer } from "lucide-react";
import { BackgroundPaths } from "@/components/ui/BackgroundPaths";
import { TRIAL_DURATION_DAYS } from "../../types";

const CAPTURE_MODES = [
  { id: "voice", icon: Mic, label: "Habla", tone: "text-iris-teal" },
  { id: "photo", icon: Camera, label: "Toma una foto", tone: "text-iris-emerald" },
  { id: "tap", icon: Pointer, label: "Un toque", tone: "text-iris-violet" },
] as const;

export function HeroCadaCentavo({ onStartTrial }: { onStartTrial: () => void }) {
  return (
    <BackgroundPaths
      title="CADA CENTAVO CUENTA"
      className="min-h-[calc(100svh-3.5rem)] py-16 sm:py-20"
      titleClassName="text-[clamp(2.75rem,11vw,7.5rem)] font-semibold uppercase leading-[0.95] tracking-[-0.045em] text-balance"
      pathClassNames={["text-iris-emerald", "text-iris-violet"]}
    >
      {/* Soft canvas scrim keeps body copy legible where the paths cross it */}
      <div
        aria-hidden="true"
        className="colibri-hero-scrim pointer-events-none absolute inset-x-0 top-[38%] bottom-[-6%] -z-10"
      />

      <p className="mt-6 sm:mt-8 font-serif italic text-[1.75rem] sm:text-4xl lg:text-[2.75rem] leading-tight text-iris-emerald text-balance">
        Tu dinero bajo control.
      </p>

      <p className="mt-2 text-base sm:text-xl font-medium text-ink text-balance">
        Con solo hablar o tomar una foto.
      </p>

      <p className="mx-auto mt-4 max-w-[56ch] text-sm sm:text-base text-muted leading-relaxed text-pretty">
        Toma foto a un ticket, dicta tus pagos recurrentes o abona a una deuda en
        un toque.{" "}
        <span translate="no" className="text-ink font-medium">
          Colibrí
        </span>{" "}
        ordena tus tarjetas en <span translate="no">Q</span> y{" "}
        <span translate="no">US$</span>, inversiones e informes para que sepas
        cuánto te queda libre este mes.
      </p>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5">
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
          className="btn-secondary min-h-12 !px-5 text-sm font-medium inline-flex items-center justify-center bg-canvas/80 backdrop-blur-sm"
        >
          Ver ejemplos en video
        </a>
      </div>

      <ul
        aria-label="Formas de registrar en Colibrí"
        className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs text-ink"
      >
        {CAPTURE_MODES.map(({ id, icon: Icon, label, tone }) => (
          <li
            key={id}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas/80 backdrop-blur-sm px-3 py-1.5"
          >
            <Icon size={13} className={`${tone} shrink-0`} aria-hidden="true" />
            <span>{label}</span>
          </li>
        ))}
      </ul>

      <p className="mt-5 text-xs text-subtle text-pretty">
        Sin tarjeta al iniciar · Tour guiado al entrar · Después pagas con{" "}
        <a href="#precio" className="text-ink underline hover:text-iris-emerald">
          tarjeta mensual o transferencia local
        </a>
      </p>
    </BackgroundPaths>
  );
}
