"use client";

import { Camera, HandCoins, Mic } from "lucide-react";
import { ColibriLogo } from "@/components/ui/ColibriLogo";
import { useCountUp } from "../../hooks/use-count-up";
import { useInView } from "../../hooks/use-in-view";
import { formatGtqLanding } from "../../utils/count-up";

const LEDGER_STATIONS = [
  {
    id: "photo",
    delayMs: 140,
    icon: Camera,
    modeLabel: "Foto · 3 s",
    title: "Supermercado La Torre",
    meta: "Ticket leído · BAC Clásica",
    amount: "−Q185.50",
  },
  {
    id: "voice",
    delayMs: 360,
    icon: Mic,
    modeLabel: "Voz · 5 s",
    title: "«Pago internet cada día 10»",
    meta: "Compromiso mensual programado",
    amount: "Q295.00/mes",
  },
  {
    id: "debt",
    delayMs: 580,
    icon: HandCoins,
    modeLabel: "Un toque",
    title: "Abono a préstamo de Juan",
    meta: "Saldo baja Q1,500 → Q1,000",
    amount: "−Q500.00",
  },
] as const;

export function HeroFlightScene() {
  const { ref, inView } = useInView<HTMLDivElement>({ threshold: 0.15 });

  const freeLiquidity = useCountUp({
    from: 2480,
    to: 3550,
    delayMs: 680,
    durationMs: 760,
    active: inView,
  });

  return (
    <div
      ref={ref}
      data-in-view={inView ? "true" : "false"}
      aria-label="Demostración animada: Colibrí transforma fotos, voz y abonos en tu liquidez libre a 30 días"
      className="rounded-2xl border border-line-strong bg-surface-1 overflow-hidden flex flex-col"
    >
      {/* Notion-style monochrome document header bar */}
      <div className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="colibri-bird-float shrink-0">
            <ColibriLogo variant="mark" size={32} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-ink leading-tight">
              Flujo real en 5 segundos
            </p>
            <p className="text-[11px] text-subtle leading-tight">
              Captura automática a libro bimoneda
            </p>
          </div>
        </div>

        <span className="font-mono text-[11px] text-subtle tabular-nums shrink-0">
          Q · US$
        </span>
      </div>

      {/* 3 Staggered Database-Style Capture Rows */}
      <div className="divide-y divide-line">
        {LEDGER_STATIONS.map((station) => {
          const Icon = station.icon;
          return (
            <div
              key={station.id}
              style={
                {
                  "--bloom-delay": `${station.delayMs}ms`,
                } as React.CSSProperties
              }
              className="colibri-bloom-card px-4 py-3 flex items-center justify-between gap-3 bg-canvas"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink">
                  <Icon size={14} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs sm:text-[13px] font-semibold text-ink leading-snug">
                    {station.title}
                  </p>
                  <p className="text-[11px] text-muted leading-snug">
                    <span className="font-medium text-ink">
                      {station.modeLabel}
                    </span>{" "}
                    · {station.meta}
                  </p>
                </div>
              </div>
              <span
                translate="no"
                className="font-mono text-xs font-semibold text-ink tabular-nums shrink-0"
              >
                {station.amount}
              </span>
            </div>
          );
        })}
      </div>

      {/* Destination Readout: Live 30-Day Free Liquidity Counter */}
      <div
        style={{ "--bloom-delay": "660ms" } as React.CSSProperties}
        className="colibri-bloom-card border-t border-line-strong bg-surface p-4 space-y-2.5"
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
            className="font-mono text-xl sm:text-2xl font-bold text-success tabular-nums tracking-tight"
          >
            {formatGtqLanding(freeLiquidity)}
          </p>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-soft">
          <div className="bg-success h-full w-[72%] rounded-full" />
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-subtle font-mono tabular-nums">
          <span>Cupo seguro hoy: Q118.33/día</span>
          <span className="text-success font-sans font-medium">
            Sin sorpresas a fin de mes
          </span>
        </div>
      </div>
    </div>
  );
}
