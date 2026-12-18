"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Circle, Code2, Plus, Target } from "lucide-react";
import { useData } from "@/lib/data-context";
import { todayISO, weekStartISO } from "@/lib/plan-calendar";
import { purposeLabelFor } from "@/lib/purpose";
import { usePersist } from "@/lib/use-persist";
import { GlassCard, PrimaryButton } from "@/components/ui/Glass";
import { SaveBanner } from "@/components/ui/Archive";
import {
  computeSoftwareSummary,
  DURATION_PRESETS,
  formatMinutesCompact,
} from "../utils/software-summary";

/**
 * First-class Home (`Hoy`) quick-access card for Software/Purpose:
 * - Immediate consultation of weekly minutes, today's progress, active weekly goal, and latest session.
 * - 2-tap inline session logger (duration preset chip + short deliverable + Save).
 */
export function SoftwareQuickCard() {
  const { data, addSoftwareSession, saveSoftwareWeekly } = useData();
  const { persist, msg, busy } = usePersist();

  const today = todayISO();
  const week = weekStartISO(today);
  const dynLabel = purposeLabelFor(data.profile.settings);

  const summary = useMemo(
    () => computeSoftwareSummary(data.software_sessions, data.software_weekly, today, week),
    [data.software_sessions, data.software_weekly, today, week]
  );

  const [minutes, setMinutes] = useState<number>(60);
  const [deliverable, setDeliverable] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);

  const handleQuickSave = () => {
    const clean = deliverable.trim();
    if (!clean && minutes <= 0) return;
    void persist(
      () => {
        addSoftwareSession({
          date: today,
          minutes,
          deliverable: clean || `Bloque de ${dynLabel.toLowerCase()}`,
          notes: "",
        });
      },
      "Sesión guardada en la nube.",
      {
        clear: () => {
          setDeliverable("");
          setComposerOpen(false);
        },
      }
    );
  };

  const handleToggleWeeklyDone = () => {
    if (!summary.activeWeekly) return;
    void persist(
      () => {
        saveSoftwareWeekly({
          week_start: week,
          deliverable_text: summary.activeWeekly!.deliverable_text,
          done: !summary.activeWeekly!.done,
        });
      },
      !summary.activeWeekly.done ? "Meta semanal marcada como completada." : "Meta semanal en curso."
    );
  };

  return (
    <GlassCard className="border-primary/30 space-y-3">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-primary-bright font-semibold flex items-center gap-1.5">
            <Code2 size={13} /> {dynLabel} · esta semana
          </p>
          <h2 className="text-base font-semibold text-ink mt-0.5 tabular-nums">
            {formatMinutesCompact(summary.weekMinutes)}
            <span className="text-xs font-normal text-muted ml-1.5">
              · {summary.weekSessionCount}{" "}
              {summary.weekSessionCount === 1 ? "sesión" : "sesiones"}
              {summary.todayMinutes > 0 ? ` · hoy ${summary.todayMinutes}m` : ""}
            </span>
          </h2>
        </div>
        <Link
          href="/software"
          className="text-xs text-primary-bright hover:underline shrink-0 inline-flex items-center gap-0.5"
        >
          <span>Abrir</span>
          <ArrowRight size={12} />
        </Link>
      </div>

      {/* Active Weekly Goal consultation & 1-tap toggle */}
      {summary.activeWeekly && summary.activeWeekly.deliverable_text.trim() ? (
        <div className="rounded-xl border border-line bg-surface-soft/55 px-3 py-2 flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2 min-w-0">
            <Target size={14} className="mt-0.5 shrink-0 text-primary-bright" />
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-subtle font-semibold">
                Meta de la semana
              </p>
              <p
                className={`text-xs leading-snug mt-0.5 ${
                  summary.activeWeekly.done ? "line-through text-muted" : "text-ink font-medium"
                }`}
              >
                {summary.activeWeekly.deliverable_text}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleToggleWeeklyDone}
            className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition active:scale-95 ${
              summary.activeWeekly.done
                ? "border-emerald-500/45 bg-emerald-500/15 text-primary-bright"
                : "border-line bg-surface-raised text-muted hover:text-ink"
            }`}
          >
            {summary.activeWeekly.done ? (
              <>
                <Check size={11} strokeWidth={2.5} />
                Lista
              </>
            ) : (
              <>
                <Circle size={11} />
                En curso
              </>
            )}
          </button>
        </div>
      ) : (
        <Link
          href="/software"
          className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-line bg-surface-soft/35 px-3 py-2 text-xs text-muted hover:text-ink hover:border-primary/45 transition"
        >
          <span className="inline-flex items-center gap-1.5">
            <Target size={13} className="text-primary-bright" />
            Define tu meta semanal de {dynLabel.toLowerCase()}
          </span>
          <ArrowRight size={12} className="shrink-0" />
        </Link>
      )}

      {/* Latest session quick consultation */}
      {summary.latestSession && (
        <p className="text-[11px] text-muted truncate">
          <span className="text-subtle">Última:</span>{" "}
          <strong className="text-ink font-medium">{summary.latestSession.minutes} min</strong>
          {summary.latestSession.deliverable ? ` · ${summary.latestSession.deliverable}` : ""}{" "}
          <span className="text-subtle">({summary.latestSession.date})</span>
        </p>
      )}

      {/* Inline 2-tap Quick Logger */}
      {composerOpen ? (
        <div className="space-y-2.5 rounded-xl border border-line bg-surface-soft/50 p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {DURATION_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setMinutes(preset)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition active:scale-95 ${
                  minutes === preset
                    ? "border-primary bg-primary text-white"
                    : "border-line bg-surface-raised text-muted hover:text-ink"
                }`}
              >
                {preset} min
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={deliverable}
              onChange={(e) => setDeliverable(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleQuickSave();
                }
              }}
              placeholder={`¿Qué avanzaste en ${dynLabel.toLowerCase()}?`}
              className="input-field !py-2 text-xs flex-1 min-w-0"
            />
            <PrimaryButton
              disabled={busy}
              onClick={handleQuickSave}
              className="!py-2 !px-3 text-xs shrink-0"
            >
              {busy ? "…" : "Guardar"}
            </PrimaryButton>
          </div>
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="text-[11px] text-subtle hover:text-ink"
            >
              Cancelar
            </button>
            <Link href="/software" className="text-[11px] text-primary-bright hover:underline">
              Agregar notas o meta →
            </Link>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <PrimaryButton
            onClick={() => setComposerOpen(true)}
            className="flex-1 sm:flex-none !py-2 !px-3.5 text-xs inline-flex items-center justify-center gap-1.5"
          >
            <Plus size={14} />
            <span>Registrar sesión rápida</span>
          </PrimaryButton>
          <Link
            href="/software"
            className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-medium text-ink hover:border-primary/50 transition"
          >
            <span>Historial y meta</span>
          </Link>
        </div>
      )}

      <SaveBanner msg={msg} busy={busy} />
    </GlassCard>
  );
}
