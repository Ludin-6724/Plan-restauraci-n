"use client";

import { useMemo, useState } from "react";
import { useData } from "@/lib/data-context";
import { todayISO, toLocalISODate } from "@/lib/plan-calendar";
import { computeDailyScore } from "@/lib/scoring";
import { GlassCard, PageHeader } from "@/components/ui/Glass";

type ScoreLevel = {
  label: "bueno" | "medio" | "bajo";
  title: string;
  symbol: string;
  barClass: string;
  badgeClass: string;
};

function getScoreLevel(score: number): ScoreLevel {
  if (score >= 75) {
    return {
      label: "bueno",
      title: "Bueno",
      symbol: "▲",
      barClass: "bg-primary-bright",
      badgeClass: "bg-success-soft border-success-line text-success",
    };
  }
  if (score >= 45) {
    return {
      label: "medio",
      title: "Medio",
      symbol: "●",
      barClass: "bg-warning",
      badgeClass: "bg-warning-soft border-warning-line text-warning",
    };
  }
  return {
    label: "bajo",
    title: "Bajo",
    symbol: "▼",
    barClass: "bg-danger",
    badgeClass: "bg-danger-soft border-danger-line text-danger-text",
  };
}

const BREAKDOWN_LABELS: Record<string, string> = {
  rutina: "Rutina",
  verdades: "Verdades",
  palabra: "Palabra",
  lecturas: "Lecturas",
  ejercicio: "Ejercicio",
  proposito: "Propósito",
  diario: "Diario",
};

export default function ProgresoPage() {
  const { data } = useData();
  const today = todayISO();
  const scores = useMemo(() => {
    if (data.daily_scores?.length) return data.daily_scores.slice(-30);
    // Compute fallback local dates matching todayISO() to avoid UTC off-by-one shifts
    const days: string[] = [];
    const now = new Date();
    for (let i = 29; i >= 0; i--) {
      const localDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      days.push(toLocalISODate(localDay));
    }
    let prev: number | null = null;
    return days.map((date) => {
      const s = computeDailyScore(data, date, prev);
      prev = s.score;
      return s;
    });
  }, [data]);

  const [selected, setSelected] = useState(today);
  const current = scores.find((s) => s.date === selected) || scores[scores.length - 1];
  const currentLevel = current ? getScoreLevel(current.score) : null;
  const max = Math.max(100, ...scores.map((s) => s.score), 1);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Progreso"
        subtitle="Puntaje diario de los últimos 30 días. Toca una barra para ver el detalle."
      />

      <GlassCard className="space-y-4">
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted"
          aria-label="Leyenda de niveles de puntaje"
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-sm bg-primary-bright" aria-hidden="true" />
            <span aria-hidden="true">▲</span>
            <span>Bueno (75–100)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-sm bg-warning" aria-hidden="true" />
            <span aria-hidden="true">●</span>
            <span>Medio (45–74)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-sm bg-danger" aria-hidden="true" />
            <span aria-hidden="true">▼</span>
            <span>Bajo (0–44)</span>
          </span>
        </div>

        <div className="relative h-40">
          {/* Reference threshold guides for non-color visual comparison */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-line"
            style={{ bottom: `${(75 / max) * 100}%` }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-line"
            style={{ bottom: `${(45 / max) * 100}%` }}
          />
          <div
            className="relative flex items-end gap-1 h-full"
            role="group"
            aria-label="Puntaje de los últimos 30 días"
          >
            {scores.map((s) => {
              const h = Math.max(4, (s.score / max) * 100);
              const level = getScoreLevel(s.score);
              const active = s.date === selected;
              return (
                <button
                  key={s.date}
                  type="button"
                  title={`${s.date}: Puntaje ${s.score}/100 (${level.title})`}
                  aria-label={`${s.date}: puntaje ${s.score} de 100, nivel ${level.label}`}
                  aria-pressed={active}
                  onClick={() => setSelected(s.date)}
                  className={`flex-1 min-w-0 rounded-t transition ${level.barClass} ${
                    active ? "ring-2 ring-ink opacity-100" : "opacity-80 hover:opacity-100"
                  }`}
                  style={{ height: `${h}%` }}
                />
              );
            })}
          </div>
        </div>
        <div className="flex justify-between text-xs text-subtle">
          <span>{scores[0]?.date}</span>
          <span>Hoy</span>
        </div>
      </GlassCard>

      {current && currentLevel && (
        <GlassCard className="space-y-3">
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold text-ink">{current.date}</h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${currentLevel.badgeClass}`}
              >
                <span aria-hidden="true">{currentLevel.symbol}</span>
                <span>{currentLevel.title}</span>
              </span>
            </div>
            <p className="text-3xl font-bold text-ink" aria-label={`Puntaje ${current.score} de 100`}>
              <span className="text-xs font-medium text-subtle mr-2">Puntaje</span>
              {current.score}
              <span className="text-sm font-normal text-subtle">/100</span>
            </p>
          </div>
          <p
            className={`text-sm font-medium ${
              current.delta > 0
                ? "text-primary-bright"
                : current.delta < 0
                  ? "text-danger-text"
                  : "text-muted"
            }`}
          >
            {current.delta > 0 && `↑ Subiste ${current.delta} pts vs día anterior`}
            {current.delta < 0 && `↓ Bajaste ${Math.abs(current.delta)} pts vs día anterior`}
            {current.delta === 0 && "→ Sin cambio vs día anterior"}
          </p>

          {current.reasons_up.length > 0 && (
            <div>
              <p className="text-xs uppercase tracking-wide text-primary-bright mb-1">Por qué subiste / cumpliste</p>
              <ul className="text-sm text-muted space-y-1 list-disc pl-5">
                {current.reasons_up.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}

          {current.reasons_down.length > 0 && (
            <div>
              <p className="text-xs uppercase tracking-wide text-danger-text mb-1">Por qué bajaste / te descuidaste</p>
              <ul className="text-sm text-muted space-y-1 list-disc pl-5">
                {current.reasons_down.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 text-xs text-muted pt-2 border-t border-line">
            {Object.entries(current.breakdown).map(([k, v]) => (
              <div key={k} className="flex justify-between">
                <span className="capitalize">{BREAKDOWN_LABELS[k] ?? k}</span>
                <span>{Math.round(v * 100)}%</span>
              </div>
            ))}
          </div>
        </GlassCard>
      )}
    </div>
  );
}
