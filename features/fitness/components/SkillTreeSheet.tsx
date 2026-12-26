"use client";

import { useMemo, useState } from "react";
import { Bike, Check } from "lucide-react";
import { SlideSheet } from "@/components/ui/SlideSheet";
import { PrimaryButton } from "@/components/ui/Glass";
import type { FitnessProfile, MovementChainId } from "@/lib/types";
import {
  getExerciseAtLevel,
  getExercisesForChain,
  MOVEMENT_CHAINS,
} from "../data/catalog";
import { KineticExerciseFigure } from "./KineticExerciseFigure";

export function SkillTreeSheet({
  open,
  profile,
  onClose,
  onSelectLevel,
}: {
  open: boolean;
  profile: FitnessProfile;
  onClose: () => void;
  onSelectLevel: (chainId: MovementChainId, level: number) => void;
}) {
  const [selectedChain, setSelectedChain] = useState<MovementChainId>("push");
  const [inspectLevel, setInspectLevel] = useState<number | null>(null);

  const currentLevel = profile.progressions[selectedChain]?.level ?? 1;
  const activeLevel = inspectLevel ?? currentLevel;
  const chainExercises = useMemo(
    () => getExercisesForChain(selectedChain),
    [selectedChain]
  );
  const inspectedEx = getExerciseAtLevel(selectedChain, activeLevel);

  return (
    <SlideSheet
      open={open}
      title="Árbol de progresiones"
      subtitle="6 patrones · 30 niveles de calistenia"
      onClose={onClose}
      footer={
        inspectedEx.level !== currentLevel ? (
          <PrimaryButton
            onClick={() => onSelectLevel(selectedChain, inspectedEx.level)}
            className="w-full min-h-12 text-sm"
          >
            <Check size={16} /> Usar Nivel {inspectedEx.level}: {inspectedEx.shortName}
          </PrimaryButton>
        ) : (
          <PrimaryButton onClick={onClose} className="w-full min-h-12 text-sm">
            Listo (Nivel {currentLevel} activo)
          </PrimaryButton>
        )
      }
    >
      {/* Horizontal chain pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 calendar-no-scrollbar">
        {MOVEMENT_CHAINS.map((c) => {
          const active = selectedChain === c.id;
          const lvl = profile.progressions[c.id]?.level ?? 1;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setSelectedChain(c.id);
                setInspectLevel(null);
              }}
              className={`min-h-10 shrink-0 rounded-full border px-3.5 text-sm font-semibold transition inline-flex items-center gap-1.5 ${
                active
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-sunken text-muted hover:text-ink"
              }`}
            >
              <span>{c.shortTitle}</span>
              <span className="font-mono text-xs opacity-85">N{lvl}</span>
            </button>
          );
        })}
      </div>

      {/* Focused Visual Preview */}
      <div className="space-y-2.5">
        <KineticExerciseFigure
          figureKey={inspectedEx.figureKey}
          phaseLabels={inspectedEx.phaseLabels}
          tempo={inspectedEx.tempo}
          title={inspectedEx.name}
          compact
        />
        <div className="rounded-xl border border-line bg-sunken p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-ink">{inspectedEx.name}</h3>
            <span className="text-xs font-mono font-semibold text-primary-bright shrink-0">
              Nivel {inspectedEx.level}/5
            </span>
          </div>
          <p className="text-xs text-muted">{inspectedEx.unlockCriteria}</p>
          <p className="text-xs text-info flex items-start gap-1.5">
            <Bike size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>{inspectedEx.mtbBenefit}</span>
          </p>
        </div>
      </div>

      {/* Clean vertical level ladder (zero cramped 5-column grid on mobile) */}
      <div className="space-y-2">
        {chainExercises.map((ex) => {
          const isCurrent = ex.level === currentLevel;
          const isSelected = ex.level === activeLevel;
          return (
            <button
              key={ex.id}
              type="button"
              onClick={() => setInspectLevel(ex.level)}
              className={`w-full min-h-14 rounded-2xl border px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition ${
                isSelected
                  ? "border-primary-bright bg-primary/14"
                  : isCurrent
                    ? "border-success-line bg-success-soft"
                    : "border-line bg-sunken hover:border-line-strong"
              }`}
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink truncate">
                  {ex.level}. {ex.name}
                </p>
                <p className="text-xs text-muted font-mono">
                  {ex.targetSets}×
                  {ex.trackingMode === "hold" ? `${ex.targetHoldSec}s` : `${ex.targetReps} reps`}
                </p>
              </div>
              {isCurrent ? (
                <span className="rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-on-primary shrink-0">
                  Actual
                </span>
              ) : (
                <span className="text-xs text-subtle shrink-0">Ver</span>
              )}
            </button>
          );
        })}
      </div>
    </SlideSheet>
  );
}
