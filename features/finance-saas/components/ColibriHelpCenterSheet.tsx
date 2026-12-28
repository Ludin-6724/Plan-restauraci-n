"use client";

import { useState } from "react";
import { ArrowRight, Camera, Compass, Mic, Pointer, RotateCcw } from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import { openColibriForFinance } from "@/features/finance/hooks/use-finance-overview";
import {
  dispatchFinanceShellAction,
  type FinanceTabId,
} from "../navigation";
import {
  COLIBRI_FEATURE_SHOWCASE,
  type CaptureMode,
  type FeatureShowcaseId,
  type FeatureShowcaseItem,
} from "../utils/feature-showcase";
import { openColibriWelcomeTour } from "../utils/tour-storage";
import { ColibriFeatureVideo } from "./showcase/ColibriFeatureVideo";

type ModeFilter = "all" | CaptureMode;

const FILTER_OPTIONS: ReadonlyArray<{ id: ModeFilter; label: string }> = [
  { id: "all", label: "Todas (6)" },
  { id: "photo", label: "Con foto" },
  { id: "voice", label: "Con voz" },
  { id: "tap", label: "En un toque" },
];

function ModeChip({ mode, label }: { mode: CaptureMode; label: string }) {
  const Icon = mode === "photo" ? Camera : mode === "voice" ? Mic : Pointer;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-soft px-2.5 py-0.5 text-[11px] font-semibold text-ink">
      <Icon size={12} className="text-primary-bright shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function ColibriHelpCenterSheet({
  initialVideoId = null,
  onNavigateTab,
  onClose,
}: {
  initialVideoId?: FeatureShowcaseId | null;
  onNavigateTab: (tab: FinanceTabId) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<ModeFilter>("all");
  const [selectedId, setSelectedId] = useState<FeatureShowcaseId>(
    initialVideoId ?? COLIBRI_FEATURE_SHOWCASE[0]!.id
  );

  const visibleItems =
    filter === "all"
      ? COLIBRI_FEATURE_SHOWCASE
      : COLIBRI_FEATURE_SHOWCASE.filter((item) => item.mode === filter);

  const activeItem: FeatureShowcaseItem =
    visibleItems.find((item) => item.id === selectedId) ??
    visibleItems[0] ??
    COLIBRI_FEATURE_SHOWCASE[0]!;

  const handleTryAction = (item: FeatureShowcaseItem) => {
    const action = item.tryAction;
    onClose();
    window.requestAnimationFrame(() => {
      if (action.kind === "camera") {
        openColibriForFinance({ camera: true });
      } else if (action.kind === "voice") {
        openColibriForFinance({ voice: true });
      } else if (action.kind === "tab" && action.tab) {
        onNavigateTab(action.tab);
      } else if (action.kind === "shell" && action.shellAction) {
        dispatchFinanceShellAction(action.shellAction);
      }
    });
  };

  return (
    <FinanceModalFrame
      title="Cómo se hace en Colibrí"
      subtitle="Ejemplos reales en video y acceso directo a cada herramienta. Consultar esta guía nunca gasta tu cuota IA."
      onClose={onClose}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Replay Tour Controls */}
        <div className="rounded-xl border border-line bg-surface p-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-ink">
              ¿Quieres volver a ver el recorrido guiado?
            </p>
            <p className="text-xs text-muted">
              Te señalamos paso a paso dónde está cada botón en tu pantalla.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                window.requestAnimationFrame(() =>
                  openColibriWelcomeTour({ startPhase: "spotlight" })
                );
              }}
              className="btn-secondary min-h-10 px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Compass size={13} className="text-primary-bright" aria-hidden="true" />
              <span>Señalar en pantalla</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                window.requestAnimationFrame(() =>
                  openColibriWelcomeTour({ startPhase: "story" })
                );
              }}
              className="btn-primary min-h-10 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>Repetir tour completo</span>
            </button>
          </div>
        </div>

        {/* Mode Filters */}
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setFilter(opt.id);
                  const nextFirst =
                    opt.id === "all"
                      ? COLIBRI_FEATURE_SHOWCASE[0]
                      : COLIBRI_FEATURE_SHOWCASE.find((i) => i.mode === opt.id);
                  if (nextFirst) setSelectedId(nextFirst.id);
                }}
                className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "border-primary bg-primary text-on-primary"
                    : "border-line bg-surface-soft text-muted hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Two-column architectural viewer: Left selector list + Right real video & Try CTA */}
        <div className="rounded-2xl border border-line bg-surface overflow-hidden grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-line">
          <div className="md:col-span-6 divide-y divide-line">
            {visibleItems.map((item) => {
              const selected = activeItem.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full p-3.5 text-left space-y-1 transition cursor-pointer ${
                    selected ? "bg-primary/10" : "hover:bg-hover"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <ModeChip mode={item.mode} label={item.modeLabel} />
                    <span className="font-mono text-[11px] text-subtle tabular-nums">
                      {item.video.durationSec}s
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-ink">
                    {item.title}
                  </p>
                  <p className="font-mono text-[11px] text-muted truncate tabular-nums">
                    {item.examplePhrase}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="md:col-span-6 p-4 sm:p-5 flex flex-col justify-between gap-4 bg-surface-1">
            <ColibriFeatureVideo
              video={activeItem.video}
              title={activeItem.title}
              mode={activeItem.mode}
              fallbackBadge={activeItem.previewBadge}
              fallbackPhrase={activeItem.examplePhrase}
              fallbackResult={activeItem.previewResult}
              compact
            />

            <div className="space-y-2">
              <h3 className="text-sm sm:text-base font-semibold text-ink">
                {activeItem.title}
              </h3>
              <p className="text-xs text-muted leading-relaxed">
                {activeItem.outcome}
              </p>
              <div className="border-t border-line pt-2 font-mono text-[11px] tabular-nums space-y-0.5">
                <p className="text-ink">{activeItem.examplePhrase}</p>
                <p className="font-semibold text-success">
                  {activeItem.previewResult}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleTryAction(activeItem)}
              className="btn-primary w-full min-h-11 px-4 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>{activeItem.tryAction.label}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </FinanceModalFrame>
  );
}
