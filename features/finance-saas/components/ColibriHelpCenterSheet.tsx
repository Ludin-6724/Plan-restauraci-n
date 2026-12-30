"use client";

import { useState } from "react";
import {
  ArrowRight,
  Camera,
  Compass,
  Mic,
  Play,
  Pointer,
  Search,
  Wallet,
  X,
} from "lucide-react";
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
import {
  openColibriSetupWizard,
  openColibriWelcomeTour,
} from "../utils/tour-storage";
import { ColibriFeatureVideo } from "./showcase/ColibriFeatureVideo";

type ModeFilter = "all" | CaptureMode;

const FILTER_OPTIONS: ReadonlyArray<{ id: ModeFilter; label: string }> = [
  { id: "all", label: `Todas (${COLIBRI_FEATURE_SHOWCASE.length})` },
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
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<FeatureShowcaseId>(
    initialVideoId ?? COLIBRI_FEATURE_SHOWCASE[0]!.id
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleItems = COLIBRI_FEATURE_SHOWCASE.filter((item) => {
    if (filter !== "all" && item.mode !== filter) return false;
    if (!normalizedQuery) return true;
    return (
      item.title.toLowerCase().includes(normalizedQuery) ||
      item.shortLabel.toLowerCase().includes(normalizedQuery) ||
      item.outcome.toLowerCase().includes(normalizedQuery) ||
      item.examplePhrase.toLowerCase().includes(normalizedQuery)
    );
  });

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
      title="Guía, videos y tour de Colibrí"
      subtitle="Aprende las 10 herramientas con ejemplos reales en video y abre tu configuración guiada cuando quieras. Nunca consume tu cuota IA."
      onClose={onClose}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* 3 One-Tap Learning & Setup Launchers */}
        <div className="rounded-xl border border-line bg-surface p-3.5 space-y-2.5">
          <div className="space-y-0.5">
            <p className="text-xs sm:text-sm font-semibold text-ink">
              Elige cómo quieres empezar o repasar (0 cuota IA)
            </p>
            <p className="text-xs text-muted">
              Puedes configurar tus cuentas sin gastar IA, recorrer tu pantalla paso a paso o volver a ver la bienvenida.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                window.requestAnimationFrame(() =>
                  openColibriSetupWizard({ startStep: "liquid" })
                );
              }}
              className="btn-primary min-h-11 px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Wallet size={14} aria-hidden="true" />
              <span>Configurar cuentas (0 cuota)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                window.requestAnimationFrame(() =>
                  openColibriWelcomeTour({ startPhase: "spotlight" })
                );
              }}
              className="btn-secondary min-h-11 px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Compass size={14} className="text-primary-bright" aria-hidden="true" />
              <span>Tour en vivo (5 pasos)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                window.requestAnimationFrame(() =>
                  openColibriWelcomeTour({ startPhase: "story" })
                );
              }}
              className="btn-secondary min-h-11 px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Play size={14} className="text-primary-bright" aria-hidden="true" />
              <span>Ver bienvenida rápida</span>
            </button>
          </div>
        </div>

        {/* Search + Mode Filters */}
        <div className="space-y-2">
          <div className="relative">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Buscar guía o video"
              placeholder="Buscar tema (ej. tarjeta, deuda, calendario, recibo)…"
              className="input-field min-h-11 sm:min-h-9 !pl-9 !pr-11 text-base sm:text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-0.5 top-1/2 -translate-y-1/2 inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:text-ink cursor-pointer"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>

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
                  className={`min-h-11 sm:min-h-9 rounded-full border px-3 text-xs font-semibold transition cursor-pointer ${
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
        </div>

        {/* Two-column architectural viewer: Left selector list + Right real video & Try CTA */}
        <div className="rounded-2xl border border-line bg-surface overflow-hidden grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-line">
          <div className="md:col-span-6 divide-y divide-line max-h-[420px] md:max-h-[500px] overflow-y-auto">
            {visibleItems.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs font-medium text-ink">
                  No encontramos videos con «{searchQuery}».
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setFilter("all");
                  }}
                  className="btn-secondary min-h-11 sm:min-h-9 px-3 text-xs font-semibold cursor-pointer"
                >
                  Mostrar todos los videos
                </button>
              </div>
            ) : (
              visibleItems.map((item) => {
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
            })
            )}
          </div>

          <div className="md:col-span-6 p-4 sm:p-5 flex flex-col justify-between gap-4 bg-surface-1">
            <ColibriFeatureVideo
              key={activeItem.id}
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
