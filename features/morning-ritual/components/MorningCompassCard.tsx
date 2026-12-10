"use client";

import { Check, CheckCircle2, Circle, Clock, Compass, Users } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import type { MorningRitualEntry } from "@/lib/types";

export function MorningCompassCard({
  entry,
  allPillarsDone,
  compact = false,
  onToggleAction,
  onOpenAccompaniment,
}: {
  entry: MorningRitualEntry;
  allPillarsDone: boolean;
  compact?: boolean;
  onToggleAction: (actionId: string) => void;
  onOpenAccompaniment?: () => void;
}) {
  const declaration = entry.p5_declaration.trim();
  const actions = (entry.p4_actions ?? []).filter((a) => a.action.trim().length > 0);
  const doneActions = actions.filter((a) => a.completed).length;

  if (!declaration && actions.length === 0 && !allPillarsDone) {
    return null;
  }

  return (
    <GlassCard
      className={`border-primary/45 bg-primary/10 space-y-3 ${compact ? "!p-4" : ""}`}
    >
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-primary-bright font-semibold">
          {allPillarsDone ? <CheckCircle2 size={14} /> : <Compass size={14} />}
          <span>
            {allPillarsDone
              ? "Ritual completado (5/5) · Tu brújula de hoy"
              : "Tu brújula de hoy"}
          </span>
        </div>

        {onOpenAccompaniment && (
          <button
            type="button"
            onClick={onOpenAccompaniment}
            className="inline-flex items-center gap-1 text-[11px] text-primary-bright hover:underline"
          >
            <Users size={12} />
            Ver acompañante
          </button>
        )}
      </div>

      {declaration && (
        <blockquote className="rounded-2xl border border-primary/35 bg-canvas/55 px-4 py-3 text-base sm:text-lg font-medium text-ink leading-snug">
          «Hoy elijo ser <span className="text-primary-bright">{declaration}</span>»
        </blockquote>
      )}

      {actions.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-subtle">
            <span>Compromisos proactivos de hoy</span>
            <span className="tabular-nums">
              {doneActions}/{actions.length} ejecutadas
            </span>
          </div>
          <div className="space-y-1.5">
            {actions.map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() => onToggleAction(act.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border text-left transition ${
                  act.completed
                    ? "border-primary/45 bg-primary/16 text-muted line-through"
                    : "border-line bg-surface-raised/85 text-ink hover:border-primary/45"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0 flex-1">
                  {act.completed ? (
                    <Check size={15} className="text-primary-bright shrink-0" />
                  ) : (
                    <Circle size={15} className="text-subtle shrink-0" />
                  )}
                  <span className="text-sm truncate">{act.action.trim()}</span>
                </span>
                {act.time && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-primary-bright font-mono shrink-0">
                    <Clock size={11} />
                    {act.time}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {allPillarsDone && !declaration && actions.length === 0 && (
        <p className="text-xs text-muted">
          Tus 5 pilares de hoy ya están registrados y sincronizados para que tu acompañante pueda darte OK ✓.
        </p>
      )}
    </GlassCard>
  );
}
