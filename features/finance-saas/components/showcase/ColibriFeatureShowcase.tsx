"use client";

import { useRef, useState } from "react";
import { ArrowRight, Camera, Mic, Pointer } from "lucide-react";
import {
  COLIBRI_FEATURE_SHOWCASE,
  type CaptureMode,
  type FeatureShowcaseId,
} from "../../utils/feature-showcase";
import { ColibriFeatureVideo } from "./ColibriFeatureVideo";

function CaptureModeBadge({
  mode,
  label,
}: {
  mode: CaptureMode;
  label: string;
}) {
  const Icon = mode === "photo" ? Camera : mode === "voice" ? Mic : Pointer;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-semibold text-ink">
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full bg-iris-emerald shrink-0"
      />
      <Icon size={12} className="text-iris-emerald shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function ColibriFeatureShowcase({
  onStartTrial,
}: {
  onStartTrial?: () => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeId, setActiveId] = useState<FeatureShowcaseId>(
    COLIBRI_FEATURE_SHOWCASE[0]!.id
  );

  const scrollToSlide = (id: FeatureShowcaseId, index: number) => {
    setActiveId(id);
    const track = trackRef.current;
    if (!track) return;
    const child = track.children.item(index) as HTMLElement | null;
    if (!child) return;
    child.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "center",
    });
  };

  const handleTrackScroll = () => {
    const track = trackRef.current;
    if (!track) return;
    const center = track.scrollLeft + track.clientWidth / 2;
    let closestIdx = 0;
    let closestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < track.children.length; i += 1) {
      const el = track.children.item(i) as HTMLElement | null;
      if (!el) continue;
      const elCenter = el.offsetLeft + el.offsetWidth / 2;
      const dist = Math.abs(center - elCenter);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
    }
    const matched = COLIBRI_FEATURE_SHOWCASE[closestIdx];
    if (matched && matched.id !== activeId) {
      setActiveId(matched.id);
    }
  };

  return (
    <section
      id="que-puedes-hacer"
      className="scroll-mt-20 border-t border-line py-14 sm:py-20 space-y-8"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-2.5">
          <h2 className="text-2xl sm:text-3xl font-semibold leading-[1.12] tracking-[-0.025em] text-ink text-balance">
            Todo lo que haces con una foto, tu voz o un solo toque.
          </h2>
          <p className="text-sm sm:text-base text-muted leading-relaxed text-pretty max-w-[62ch]">
            Mira demostraciones reales dentro de la app: desde fotografiar un ticket
            de supermercado o dictar un gasto fijo hasta registrar un abono, revisar
            inversiones y abrir tus informes.
          </p>
        </div>

        {onStartTrial && (
          <button
            type="button"
            onClick={onStartTrial}
            className="btn-secondary min-h-11 sm:min-h-10 px-4 text-xs font-semibold inline-flex items-center gap-1.5 self-start lg:self-auto shrink-0 cursor-pointer"
          >
            <span>Probar con mis propios gastos</span>
            <ArrowRight size={13} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Mobile quick-jump pills + scroll-snap carousel (< lg) */}
      <div className="space-y-4 lg:hidden">
        <div
          role="tablist"
          aria-label="Funciones en video"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
        >
          {COLIBRI_FEATURE_SHOWCASE.map((item, idx) => {
            const active = activeId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => scrollToSlide(item.id, idx)}
                className={`min-h-10 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "border-primary bg-primary text-on-primary"
                    : "border-line bg-surface-1 text-muted hover:text-ink"
                }`}
              >
                {item.shortLabel}
              </button>
            );
          })}
        </div>

        <div
          ref={trackRef}
          onScroll={handleTrackScroll}
          className="flex snap-x snap-mandatory gap-3.5 overflow-x-auto pb-2 no-scrollbar"
        >
          {COLIBRI_FEATURE_SHOWCASE.map((item) => (
            <article
              key={item.id}
              className="w-[86%] max-w-[330px] shrink-0 snap-center rounded-2xl border border-line bg-surface-1 p-4 flex flex-col justify-between gap-4"
            >
              <ColibriFeatureVideo
                video={item.video}
                title={item.title}
                mode={item.mode}
                fallbackBadge={item.previewBadge}
                fallbackPhrase={item.examplePhrase}
                fallbackResult={item.previewResult}
                compact
              />

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <CaptureModeBadge mode={item.mode} label={item.modeLabel} />
                  <span className="font-mono text-[11px] text-subtle tabular-nums">
                    {item.video.durationSec}s
                  </span>
                </div>

                <h3 className="text-base font-semibold tracking-[-0.015em] text-ink text-balance">
                  {item.title}
                </h3>

                <p className="text-xs text-muted leading-relaxed text-pretty">
                  {item.outcome}
                </p>

                <div className="border-t border-line pt-2.5 text-xs">
                  <span className="block font-mono text-[11px] text-ink tabular-nums">
                    {item.examplePhrase}
                  </span>
                  <span className="mt-0.5 block font-mono text-[11px] font-semibold text-success tabular-nums">
                    {item.previewResult}
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* Accessible progress dots */}
        <div
          aria-hidden="true"
          className="flex items-center justify-center gap-1.5 pt-1"
        >
          {COLIBRI_FEATURE_SHOWCASE.map((item) => (
            <span
              key={item.id}
              className={`h-1.5 rounded-full transition-all ${
                activeId === item.id ? "w-5 bg-primary" : "w-1.5 bg-line-strong"
              }`}
            />
          ))}
        </div>
      </div>

      {/* Desktop 3x2 Architectural Hairline Matrix (zero nested cards) */}
      <div className="hidden lg:grid lg:grid-cols-3 rounded-2xl border border-line bg-surface-1 overflow-hidden">
        {COLIBRI_FEATURE_SHOWCASE.map((item, idx) => {
          const isTopRow = idx < 3;
          const isNotLastCol = idx % 3 !== 2;
          return (
            <article
              key={item.id}
              className={`colibri-tile-hover p-6 ${
                isTopRow ? "border-b border-line" : ""
              } ${isNotLastCol ? "border-r border-line" : ""}`}
            >
              <div className="colibri-tile-inner h-full flex flex-col justify-between gap-5">
                <ColibriFeatureVideo
                  video={item.video}
                  title={item.title}
                  mode={item.mode}
                  fallbackBadge={item.previewBadge}
                  fallbackPhrase={item.examplePhrase}
                  fallbackResult={item.previewResult}
                  compact
                />

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <CaptureModeBadge mode={item.mode} label={item.modeLabel} />
                    <span className="font-mono text-[11px] text-subtle tabular-nums">
                      {item.video.durationSec}s
                    </span>
                  </div>

                  <h3 className="text-base font-semibold tracking-[-0.015em] text-ink text-balance">
                    {item.title}
                  </h3>

                  <p className="text-sm text-muted leading-relaxed text-pretty">
                    {item.outcome}
                  </p>

                  <div className="border-t border-line pt-3 space-y-1 text-xs">
                    <p className="font-mono text-ink tabular-nums">
                      {item.examplePhrase}
                    </p>
                    <p className="font-mono font-semibold text-iris-emerald tabular-nums">
                      {item.previewResult}
                    </p>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
