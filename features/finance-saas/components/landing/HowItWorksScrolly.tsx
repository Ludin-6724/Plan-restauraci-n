"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { getFeatureShowcaseById } from "../../utils/feature-showcase";
import { COLIBRI_HOW_IT_WORKS_STEPS } from "../../utils/landing-content";
import { ColibriFeatureVideo } from "../showcase/ColibriFeatureVideo";

export function HowItWorksScrolly({
  onStartTrial,
}: {
  onStartTrial?: () => void;
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const stepRefs = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const elements = stepRefs.current.filter(
      (el): el is HTMLElement => el !== null
    );
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idxAttr = Number(
              (entry.target as HTMLElement).dataset.stepIndex ?? "0"
            );
            if (Number.isFinite(idxAttr)) {
              setActiveIdx(idxAttr);
            }
          }
        }
      },
      {
        rootMargin: "-28% 0px -42% 0px",
        threshold: 0.25,
      }
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const activeStep =
    COLIBRI_HOW_IT_WORKS_STEPS[activeIdx] ?? COLIBRI_HOW_IT_WORKS_STEPS[0]!;
  const activeShowcase = getFeatureShowcaseById(activeStep.videoId);
  const progressPct = Math.round(
    ((activeIdx + 1) / COLIBRI_HOW_IT_WORKS_STEPS.length) * 100
  );

  return (
    <section
      id="como-funciona"
      className="scroll-mt-20 py-14 sm:py-20 space-y-8 sm:space-y-10"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-2.5">
          <h2 className="text-2xl sm:text-3xl font-semibold leading-[1.12] tracking-[-0.025em] text-ink text-balance">
            De un ticket o nota de voz a claridad total en 3 pasos.
          </h2>
          <p className="text-sm sm:text-base text-muted leading-relaxed text-pretty max-w-[62ch]">
            Así trabaja Colibrí cada vez que compras algo, pagas un servicio fijo
            o quieres saber si puedes darte un gusto sin descuadrar tu mes.
          </p>
        </div>

        <a
          href="#pruebalo"
          className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-ink hover:text-iris-emerald underline self-start lg:self-auto"
        >
          <span>Probar el simulador interactivo abajo</span>
          <ArrowRight size={13} aria-hidden="true" />
        </a>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left 7 cols: 3 Scrollytelling Steps + Iridescent Progress Track */}
        <div className="lg:col-span-7 space-y-4">
          {/* Desktop horizontal step progress indicator */}
          <div
            aria-hidden="true"
            className="hidden lg:block h-1 w-full overflow-hidden rounded-full bg-surface-soft"
          >
            <div
              style={{ width: `${progressPct}%` }}
              className="colibri-iris-bar h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
            />
          </div>

          <div className="divide-y divide-line rounded-2xl border border-line bg-surface-1 overflow-hidden">
            {COLIBRI_HOW_IT_WORKS_STEPS.map((step, idx) => {
              const isActive = activeIdx === idx;
              const stepShowcase = getFeatureShowcaseById(step.videoId);
              return (
                <article
                  key={step.stepNumber}
                  ref={(el) => {
                    stepRefs.current[idx] = el;
                  }}
                  data-step-index={idx}
                  onClick={() => setActiveIdx(idx)}
                  className={`p-5 sm:p-7 transition-colors motion-reduce:transition-none lg:cursor-pointer ${
                    isActive ? "bg-surface-raised/80" : "hover:bg-hover"
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <span
                      className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-bold tabular-nums transition-colors ${
                        isActive
                          ? "colibri-iris-pill text-iris-emerald"
                          : "border-line bg-surface text-muted"
                      }`}
                    >
                      {step.stepNumber}
                    </span>

                    <div className="min-w-0 flex-1 space-y-2">
                      <h3 className="text-base sm:text-lg font-semibold tracking-[-0.015em] text-ink text-balance">
                        {step.title}
                      </h3>
                      <p className="text-sm text-muted leading-relaxed text-pretty max-w-[58ch]">
                        {step.detail}
                      </p>
                      <p className="font-mono text-xs font-semibold text-iris-emerald tabular-nums pt-0.5">
                        {step.sampleLabel}
                      </p>

                      {/* Mobile inline real video (no sticky scroll traps on small screens) */}
                      <div className="pt-3 lg:hidden">
                        <ColibriFeatureVideo
                          video={stepShowcase.video}
                          title={step.title}
                          mode={stepShowcase.mode}
                          fallbackBadge={stepShowcase.previewBadge}
                          fallbackPhrase={stepShowcase.examplePhrase}
                          fallbackResult={stepShowcase.previewResult}
                          compact
                        />
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {/* Right 5 cols: Sticky Desktop Real App Phone Stage */}
        <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-20">
          <div className="rounded-2xl border border-line-strong bg-surface-1 p-6 flex flex-col items-center gap-4 relative overflow-hidden">
            <div
              aria-hidden="true"
              className="colibri-iris-halo pointer-events-none absolute inset-x-0 -top-16 h-48 opacity-75"
            />

            <div className="relative z-10 w-full flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-iris-emerald"
                />
                <span>Paso {activeStep.stepNumber} de 3 en vivo</span>
              </span>
              <span className="font-mono text-[11px] text-subtle tabular-nums">
                Grabación real · {activeShowcase.video.durationSec}s
              </span>
            </div>

            <div className="relative z-10 w-full">
              <ColibriFeatureVideo
                video={activeShowcase.video}
                title={activeStep.title}
                mode={activeShowcase.mode}
                fallbackBadge={activeShowcase.previewBadge}
                fallbackPhrase={activeShowcase.examplePhrase}
                fallbackResult={activeShowcase.previewResult}
              />
            </div>

            {onStartTrial && (
              <button
                type="button"
                onClick={onStartTrial}
                className="relative z-10 btn-secondary w-full min-h-10 px-4 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Crear mi cuenta y probarlo gratis</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
