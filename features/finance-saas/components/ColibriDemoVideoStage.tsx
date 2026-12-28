"use client";

import { ArrowRight, Camera, Check, Mic, Pointer } from "lucide-react";
import { COLIBRI_HERO_REEL } from "../utils/feature-showcase";
import { ColibriFeatureVideo } from "./showcase/ColibriFeatureVideo";

export interface DemoVideoConfig {
  /** Local file in `public/videos/` or external MP4/WebM URL. */
  src: string;
  /** Optional poster image in `public/videos/`. */
  poster: string;
  /** Spanish WebVTT captions track. */
  captions: string;
  /** Duration in seconds shown on the play pill. */
  durationSec: number;
  /** Frame proportion: "16:9" for horizontal demos, "9:16" for vertical mobile recordings. */
  aspect: "16:9" | "9:16";
  /** Accessible title for the video player. */
  title: string;
}

export const COLIBRI_DEMO_VIDEO: DemoVideoConfig = {
  ...COLIBRI_HERO_REEL.video,
  title: COLIBRI_HERO_REEL.title,
};

const HERO_ACTION_HIGHLIGHTS = [
  {
    id: "photo",
    icon: Camera,
    title: "Toma foto a un gasto o estado de cuenta",
    detail: "Tickets, facturas o capturas de BI, BAC y Banrural sin teclear montos.",
    sample: "Ticket Supermercado · −Q185.50",
  },
  {
    id: "voice",
    icon: Mic,
    title: "Dicta gastos diarios o pagos recurrentes",
    detail: "Habla 5 segundos y Colibrí guarda el movimiento o compromiso mensual.",
    sample: "«Pago internet de Q295 cada día 10»",
  },
  {
    id: "tap",
    icon: Pointer,
    title: "Abona una deuda o consulta informes en un toque",
    detail: "Deudas con personas, tarjetas en Q y US$, inversiones y ruta con IA.",
    sample: "«Le aboné Q500 a Juan» → Saldo Q1,000",
  },
] as const;

export function ColibriDemoVideoStage({
  config = COLIBRI_DEMO_VIDEO,
  onStartTrial,
}: {
  config?: DemoVideoConfig;
  onStartTrial?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-line-strong bg-surface-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
      {/* Left 7 columns: Action-by-action breakdown */}
      <div className="lg:col-span-7 p-5 sm:p-8 flex flex-col justify-between gap-6 border-b lg:border-b-0 lg:border-r border-line">
        <div className="space-y-2">
          <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-ink text-balance">
            Así se usa en la vida real: sin hojas de cálculo ni formularios eternos.
          </h2>
          <p className="text-xs sm:text-sm text-muted leading-relaxed max-w-[56ch]">
            {COLIBRI_HERO_REEL.summary}
          </p>
        </div>

        <div className="divide-y divide-line border-t border-b border-line">
          {HERO_ACTION_HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                className="py-3.5 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-soft text-primary-bright">
                    <Icon size={15} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs sm:text-sm font-semibold text-ink">
                      {item.title}
                    </p>
                    <p className="text-xs text-muted leading-snug">
                      {item.detail}
                    </p>
                    <p className="font-mono text-[11px] text-subtle tabular-nums pt-0.5">
                      {item.sample}
                    </p>
                  </div>
                </div>
                <Check
                  size={15}
                  className="text-success shrink-0 mt-1 hidden sm:block"
                  aria-hidden="true"
                />
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <a
            href="#pruebalo"
            className="inline-flex min-h-10 items-center gap-1.5 font-semibold text-ink hover:text-primary-bright underline"
          >
            <span>Probar el simulador interactivo abajo</span>
            <ArrowRight size={13} aria-hidden="true" />
          </a>
          {onStartTrial && (
            <button
              type="button"
              onClick={onStartTrial}
              className="btn-secondary min-h-10 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Crear mi cuenta gratis</span>
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Right 5 columns: Real recorded 9:16 mobile app video */}
      <div className="lg:col-span-5 bg-surface p-5 sm:p-7 flex flex-col items-center justify-center gap-3">
        <ColibriFeatureVideo
          video={{
            src: config.src,
            poster: config.poster,
            captions: config.captions,
            durationSec: config.durationSec,
            aspect: config.aspect,
          }}
          title={config.title}
          mode="photo"
          fallbackBadge="Demostración en vivo · Colibrí"
          fallbackPhrase="Foto a ticket · Dictar recurrente · Abonar deuda"
          fallbackResult="Libre a 30 días actualizado al instante"
        />
        <p className="text-[11px] text-subtle text-center">
          Grabación real de Colibrí Finanzas en móvil (Q y US$)
        </p>
      </div>
    </div>
  );
}
