"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Camera, Mic, Zap } from "lucide-react";
import { BackgroundPaths } from "@/components/ui/BackgroundPaths";
import { ColibriLogo } from "@/components/ui/ColibriLogo";
import { TRIAL_DURATION_DAYS } from "../../types";
import {
  COLIBRI_FEATURE_SHOWCASE,
  COLIBRI_HERO_REEL,
  getFeatureShowcaseById,
} from "../../utils/feature-showcase";
import { ColibriFeatureVideo } from "../showcase/ColibriFeatureVideo";
import {
  ColibriVideoLightbox,
  type LightboxVideoItem,
} from "../showcase/ColibriVideoLightbox";

const HERO_CAPABILITIES = [
  { id: "voice", icon: Mic, label: "Notas de voz offline" },
  { id: "photo", icon: Camera, label: "Foto a tickets y bancos" },
  { id: "zero-quota", icon: Zap, label: "Consultas 0 cuota" },
] as const;

export function HeroCadaCentavo({ onStartTrial }: { onStartTrial: () => void }) {
  const [lightboxState, setLightboxState] = useState<{
    open: boolean;
    initialIndex: number;
  }>({ open: false, initialIndex: 0 });

  const accountsShowcase = getFeatureShowcaseById("accounts-hub");
  const reportsShowcase = getFeatureShowcaseById("reports");

  const heroLightboxItems = useMemo<readonly LightboxVideoItem[]>(
    () => [
      {
        id: COLIBRI_HERO_REEL.id,
        title: COLIBRI_HERO_REEL.title,
        outcome: COLIBRI_HERO_REEL.summary,
        mode: "photo",
        modeLabel: "Resumen 15s",
        video: COLIBRI_HERO_REEL.video,
        chapters: COLIBRI_HERO_REEL.chapters,
      },
      {
        id: accountsShowcase.id,
        title: accountsShowcase.title,
        outcome: accountsShowcase.outcome,
        mode: accountsShowcase.mode,
        modeLabel: accountsShowcase.modeLabel,
        examplePhrase: accountsShowcase.examplePhrase,
        previewBadge: accountsShowcase.previewBadge,
        previewResult: accountsShowcase.previewResult,
        video: accountsShowcase.video,
        chapters: accountsShowcase.chapters,
      },
      {
        id: reportsShowcase.id,
        title: reportsShowcase.title,
        outcome: reportsShowcase.outcome,
        mode: reportsShowcase.mode,
        modeLabel: reportsShowcase.modeLabel,
        examplePhrase: reportsShowcase.examplePhrase,
        previewBadge: reportsShowcase.previewBadge,
        previewResult: reportsShowcase.previewResult,
        video: reportsShowcase.video,
        chapters: reportsShowcase.chapters,
      },
    ],
    [accountsShowcase, reportsShowcase]
  );

  return (
    <>
      <BackgroundPaths
        title="CADA CENTAVO CUENTA"
        className="py-10 sm:py-14 lg:min-h-[calc(100svh-3.5rem)] lg:py-12"
        titleClassName="text-[clamp(2.45rem,8.4vw,4.65rem)] font-semibold uppercase leading-[0.95] tracking-[-0.036em] text-balance"
        header={
          <div className="mb-4 sm:mb-5 flex justify-center lg:justify-start">
            <ColibriLogo
              variant="mark"
              size={84}
              priority
              alt="Colibrí Finanzas"
              className="h-18 w-18 sm:h-21 sm:w-21"
            />
          </div>
        }
        aside={
          <div className="relative flex w-full max-w-[420px] items-center justify-center py-2">
            {/* Subtle Left Flanking Real Screen (Inicio + 6-color Donut) on xl+ */}
            <button
              type="button"
              onClick={() => setLightboxState({ open: true, initialIndex: 2 })}
              aria-label="Ver video real: Inicio, gráficas y cupo diario"
              title="Ver Inicio y gráficas en video"
              className="colibri-hero-flank colibri-hero-flank-left hidden xl:block absolute -left-8 top-10 z-0 w-[156px] overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={reportsShowcase.video.poster}
                alt="Vista real de gráficas de gastos en Colibrí Finanzas"
                className="aspect-[195/422] w-full object-cover object-top"
              />
            </button>

            {/* Subtle Right Flanking Real Screen (Colored Credit Card Slider) on xl+ */}
            <button
              type="button"
              onClick={() => setLightboxState({ open: true, initialIndex: 1 })}
              aria-label="Ver video real: Cuentas con sliders y colores"
              title="Ver Cuentas y tarjetas a color en video"
              className="colibri-hero-flank colibri-hero-flank-right hidden xl:block absolute -right-8 top-14 z-0 w-[156px] overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={accountsShowcase.video.poster}
                alt="Vista real de tarjetas bimoneda a color en Colibrí Finanzas"
                className="aspect-[195/422] w-full object-cover object-top"
              />
            </button>

            {/* Center Stage: Real Live 15s 2x Retina Hero Reel */}
            <div className="relative z-10 w-full max-w-[268px] sm:max-w-[280px] space-y-2">
              <ColibriFeatureVideo
                video={COLIBRI_HERO_REEL.video}
                title={COLIBRI_HERO_REEL.title}
                mode="photo"
                chapters={COLIBRI_HERO_REEL.chapters}
                fallbackBadge="App real · 15s"
                fallbackPhrase="Foto a ticket · Nota de voz · Cuentas a color"
                fallbackResult="Grabación real en vivo 2× Retina"
                onExpand={() =>
                  setLightboxState({ open: true, initialIndex: 0 })
                }
                className="!max-w-none shadow-xl"
              />
              <p className="text-center font-mono text-[11px] text-subtle tabular-nums">
                Grabación real de la app · 15s en vivo
              </p>
            </div>
          </div>
        }
      >
        <p className="mt-4 sm:mt-5 font-serif italic text-[1.65rem] sm:text-3xl lg:text-[2.35rem] leading-tight text-ink text-balance">
          Tu pisto bajo control.
        </p>

        <p className="mt-1.5 text-base sm:text-lg font-medium text-ink text-balance">
          Con solo hablar o tomar una foto.
        </p>

        <p className="mx-auto lg:mx-0 mt-3 max-w-[54ch] text-sm sm:text-base text-muted leading-relaxed text-pretty">
          Envía una nota de voz como en WhatsApp, fotografía un ticket o escanea
          tu estado de cuenta.{" "}
          <span translate="no" className="text-ink font-medium">
            Colibrí
          </span>{" "}
          ordena tus tarjetas en <span translate="no">Q</span> y{" "}
          <span translate="no">US$</span>, pagos fijos, deudas e inversiones
          para decirte cuánto te queda libre este mes y hoy.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center lg:justify-start gap-2.5">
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
            className="btn-secondary min-h-12 !px-5 text-sm font-medium inline-flex items-center justify-center bg-canvas/90"
          >
            Ver los {COLIBRI_FEATURE_SHOWCASE.length} videos reales
          </a>
        </div>

        <ul
          aria-label="Capacidades reales de Colibrí Finanzas"
          className="mt-5 flex flex-wrap items-center justify-center lg:justify-start gap-2 text-xs text-ink"
        >
          {HERO_CAPABILITIES.map(({ id, icon: Icon, label }) => (
            <li
              key={id}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas/95 px-3 py-1.5"
            >
              <Icon size={13} className="text-success shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </li>
          ))}
        </ul>

        <p className="mt-4 text-xs text-subtle text-pretty">
          Sin tarjeta al iniciar · Sin claves bancarias · Después pagas con{" "}
          <a
            href="#precio"
            className="text-ink underline underline-offset-4 hover:text-muted"
          >
            tarjeta mensual o transferencia local
          </a>
        </p>
      </BackgroundPaths>

      {lightboxState.open && (
        <ColibriVideoLightbox
          items={heroLightboxItems}
          initialIndex={lightboxState.initialIndex}
          onClose={() =>
            setLightboxState((prev) => ({ ...prev, open: false }))
          }
          onPrimaryAction={() => onStartTrial()}
          primaryActionLabel={`Empezar ${TRIAL_DURATION_DAYS} días gratis`}
        />
      )}
    </>
  );
}
