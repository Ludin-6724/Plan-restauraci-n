"use client";

import { useId } from "react";
import { Camera, HandCoins, Mic, Sparkles } from "lucide-react";
import { useCountUp } from "../../hooks/use-count-up";
import { useInView } from "../../hooks/use-in-view";
import { formatGtqLanding } from "../../utils/count-up";
import {
  ColibriFlightBird,
  ColibriFlightBirdGroup,
} from "./ColibriFlightBird";

/**
 * C1-smooth forward-flowing flight trajectory in shared 436x404 SVG user units.
 * Monotonically positive dx/dt ensures `offset-rotate: auto` keeps the hummingbird
 * flying beak-first down the unobstructed right corridor and flaring to a level
 * hover directly on the perch point (392, 250) above the 30-day liquidity counter.
 */
const FLIGHT_PATH_DESKTOP =
  "M 48 50 C 256 36, 396 42, 402 132 C 405 176, 404 252, 412 250";
const PERCH_X = 412;
const PERCH_Y = 250;

const FLIGHT_STATIONS = [
  {
    id: "photo",
    delayMs: 360,
    icon: Camera,
    modeLabel: "Foto · 3 s",
    title: "Supermercado La Torre",
    meta: "Ticket leído · BAC Clásica",
    amount: "−Q185.50",
    amountTone: "text-ink",
  },
  {
    id: "voice",
    delayMs: 840,
    icon: Mic,
    modeLabel: "Voz · 5 s",
    title: "«Pago internet cada día 10»",
    meta: "Compromiso mensual programado",
    amount: "Q295.00/mes",
    amountTone: "text-iris-teal",
  },
  {
    id: "debt",
    delayMs: 1320,
    icon: HandCoins,
    modeLabel: "Un toque",
    title: "Abono a préstamo de Juan",
    meta: "Saldo baja Q1,500 → Q1,000",
    amount: "−Q500.00",
    amountTone: "text-iris-violet",
  },
] as const;

export function HeroFlightScene() {
  const uid = useId();
  const trailGradId = `hero-trail-${uid}`;
  const { ref, inView } = useInView<HTMLDivElement>({ threshold: 0.15 });

  const freeLiquidity = useCountUp({
    from: 2480,
    to: 3550,
    delayMs: 1480,
    durationMs: 840,
    active: inView,
  });

  return (
    <div
      ref={ref}
      data-in-view={inView ? "true" : "false"}
      aria-label="Demostración animada: Colibrí transforma fotos, voz y abonos en tu liquidez libre a 30 días"
      className="relative rounded-2xl border border-line-strong bg-surface-1 p-4 sm:px-4 sm:py-5 overflow-hidden min-h-[404px] flex flex-col justify-between"
    >
      {/* Subtle iridescent ambient halo */}
      <div
        aria-hidden="true"
        className="colibri-iris-halo pointer-events-none absolute -right-12 -top-12 h-64 w-64 rounded-full opacity-80"
      />

      {/* Unified SVG coordinate space for trail, perch node & flying hummingbird (sm+) */}
      <svg
        viewBox="0 0 436 404"
        fill="none"
        aria-hidden="true"
        preserveAspectRatio="xMaxYMid meet"
        className="pointer-events-none absolute inset-0 z-20 hidden sm:block h-full w-full"
      >
        <defs>
          <linearGradient
            id={trailGradId}
            x1="52"
            y1="44"
            x2="394"
            y2="252"
            gradientUnits="userSpaceOnUse"
          >
            <stop
              offset="0%"
              stopColor="var(--color-iris-emerald)"
              stopOpacity="0.88"
            />
            <stop
              offset="52%"
              stopColor="var(--color-iris-teal)"
              stopOpacity="0.78"
            />
            <stop
              offset="100%"
              stopColor="var(--color-iris-violet)"
              stopOpacity="0.96"
            />
          </linearGradient>
        </defs>

        <path
          d={FLIGHT_PATH_DESKTOP}
          stroke={`url(#${trailGradId})`}
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="4 5"
          opacity="0.24"
        />

        <path
          d={FLIGHT_PATH_DESKTOP}
          pathLength={1000}
          stroke={`url(#${trailGradId})`}
          strokeWidth="2.25"
          strokeLinecap="round"
          className="colibri-flight-trail"
        />

        {/* Destination perch target right at the trail terminus */}
        <circle
          cx={PERCH_X}
          cy={PERCH_Y}
          r="7"
          stroke="var(--color-iris-violet)"
          strokeOpacity="0.32"
          strokeWidth="1.2"
        />
        <circle
          cx={PERCH_X}
          cy={PERCH_Y}
          r="2.6"
          fill="var(--color-iris-violet)"
          fillOpacity="0.9"
        />

        <g
          style={
            {
              offsetPath: `path('${FLIGHT_PATH_DESKTOP}')`,
            } as React.CSSProperties
          }
          className="colibri-flight-carrier"
        >
          <ColibriFlightBirdGroup scale={0.78} />
        </g>
      </svg>

      {/* Top scene status bar + mobile hummingbird perch */}
      <div className="relative z-10 flex items-center justify-between gap-2 pb-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold text-iris-emerald colibri-iris-pill">
          <Sparkles size={12} aria-hidden="true" />
          <span>Flujo real en 5 segundos</span>
        </span>

        <div className="sm:hidden colibri-bird-float">
          <ColibriFlightBird size={44} />
        </div>

        <span className="hidden sm:inline font-mono text-[11px] text-subtle tabular-nums">
          Q · US$ sincronizados
        </span>
      </div>

      {/* 3 Staggered Blooming Capture Cards leaving right flight lane unobstructed on sm+ */}
      <div className="relative z-10 space-y-2 my-2">
        {FLIGHT_STATIONS.map((station, idx) => {
          const Icon = station.icon;
          const indentClass =
            idx === 1
              ? "sm:ml-1.5 sm:mr-10"
              : idx === 2
                ? "sm:ml-3 sm:mr-10"
                : "sm:mr-13";
          return (
            <div
              key={station.id}
              style={
                {
                  "--bloom-delay": `${station.delayMs}ms`,
                } as React.CSSProperties
              }
              className={`colibri-bloom-card rounded-xl border border-line bg-canvas/92 px-3 py-2.5 backdrop-blur-xs flex items-center justify-between gap-2 ${indentClass}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-raised text-iris-emerald">
                  <Icon size={13} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink leading-snug">
                    {station.title}
                  </p>
                  <p className="text-[11px] text-muted leading-snug">
                    <span className="font-medium text-subtle">
                      {station.modeLabel}
                    </span>{" "}
                    · {station.meta}
                  </p>
                </div>
              </div>
              <span
                translate="no"
                className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${station.amountTone}`}
              >
                {station.amount}
              </span>
            </div>
          );
        })}
      </div>

      {/* Destination Perch Card: Live 30-Day Free Liquidity Counter */}
      <div
        style={{ "--bloom-delay": "1460ms" } as React.CSSProperties}
        className="colibri-bloom-card relative z-10 rounded-xl border border-line-strong bg-surface-raised p-3.5 space-y-2"
      >
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-ink">
              Liquidez libre a 30 días
            </p>
            <p className="text-[11px] text-muted">
              Banco + efectivo − tarjetas al corte − fijos
            </p>
          </div>
          <p
            translate="no"
            className="font-mono text-xl sm:text-2xl font-bold text-iris-emerald tabular-nums tracking-tight"
          >
            {formatGtqLanding(freeLiquidity)}
          </p>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-soft">
          <div className="colibri-iris-bar h-full w-[72%] rounded-full" />
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-subtle font-mono tabular-nums">
          <span>Cupo seguro hoy: Q118.33/día</span>
          <span className="text-iris-emerald font-sans font-medium">
            Sin sorpresas a fin de mes
          </span>
        </div>
      </div>
    </div>
  );
}
