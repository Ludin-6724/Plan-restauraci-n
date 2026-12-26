"use client";

import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bike,
  CalendarClock,
  CheckCircle2,
  Flame,
  Flag,
  Mountain,
  Scale,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import type { ExerciseDiscipline, WeightUnit } from "@/lib/types";
import type {
  BodyBalanceEntry,
  HeatmapDayCell,
  MtbSummaryMetrics,
  WeeklyVolumePoint,
} from "../types";
import {
  displayWeightValue,
  formatWeight,
  formatWeightDelta,
  type BodyMetricsSummary,
} from "../engine/body-metrics";
import type { RaceReadinessAssessment } from "../engine/race-readiness";

export const DISCIPLINE_META: Record<
  ExerciseDiscipline,
  { label: string; short: string; colorVar: string; badgeClass: string }
> = {
  calisthenics: {
    label: "Calistenia",
    short: "Calist.",
    colorVar: "var(--primary)",
    badgeClass: "bg-success-soft border-success-line text-primary-bright",
  },
  mtb: {
    label: "Ciclismo MTB",
    short: "MTB",
    colorVar: "var(--info)",
    badgeClass: "bg-info-soft border-info-line text-info",
  },
  mobility: {
    label: "Movilidad",
    short: "Movil.",
    colorVar: "var(--spiritual)",
    badgeClass: "bg-spiritual-soft border-spiritual-line text-spiritual",
  },
  walk: {
    label: "Caminata",
    short: "Camin.",
    colorVar: "var(--warning)",
    badgeClass: "bg-warning-soft border-warning-line text-warning",
  },
  other: {
    label: "General",
    short: "Gral.",
    colorVar: "var(--text-subtle)",
    badgeClass: "bg-surface-soft border-line text-muted",
  },
};

/**
 * 12-week (84-day) Consistency Heatmap coded by discipline & training load.
 */
export function ConsistencyHeatmap({ cells }: { cells: HeatmapDayCell[] }) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const activeCell =
    cells.find((c) => c.date === selectedDate) ??
    [...cells].reverse().find((c) => c.sessions > 0) ??
    cells[cells.length - 1];

  // Group into 12 columns of 7 days
  const weeks: HeatmapDayCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  const activeDays = cells.filter((c) => c.sessions > 0).length;

  return (
    <GlassCard className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Flame size={15} className="text-primary-bright shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-ink">
            Constancia de las últimas 12 semanas
          </h3>
        </div>
        <span className="tag tag--accent">{activeDays} días activos</span>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
        {(["calisthenics", "mtb", "mobility", "walk"] as ExerciseDiscipline[]).map((d) => (
          <span key={d} className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ background: DISCIPLINE_META[d].colorVar }}
              aria-hidden="true"
            />
            {DISCIPLINE_META[d].label}
          </span>
        ))}
      </div>

      <div className="overflow-x-auto pb-1">
        <div
          className="grid gap-1.5 min-w-[260px]"
          style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}
          role="grid"
          aria-label="Mapa de calor de actividad física de 12 semanas"
        >
          {weeks.map((week, wIdx) => (
            <div key={wIdx} className="grid grid-rows-7 gap-1.5">
              {week.map((cell) => {
                const isSelected = activeCell?.date === cell.date;
                const fill = cell.dominantDiscipline
                  ? DISCIPLINE_META[cell.dominantDiscipline].colorVar
                  : "var(--surface-sunken)";
                const opacity =
                  cell.intensity === 0
                    ? 1
                    : cell.intensity === 1
                      ? 0.42
                      : cell.intensity === 2
                        ? 0.65
                        : cell.intensity === 3
                          ? 0.85
                          : 1;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => setSelectedDate(cell.date)}
                    title={`${cell.date}: ${cell.minutes} min (${cell.sessions} ses.)`}
                    aria-label={`${cell.date}: ${cell.minutes} minutos`}
                    className={`aspect-square w-full min-h-3.5 rounded-[4px] border transition ${
                      isSelected ? "border-ink scale-110" : "border-line/70 hover:border-line-strong"
                    }`}
                    style={{ background: fill, opacity }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {activeCell && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-sunken px-3 py-2 text-xs">
          <span className="font-mono text-muted">{activeCell.date}</span>
          {activeCell.sessions > 0 ? (
            <span className="text-ink font-medium">
              {activeCell.dominantDiscipline ? DISCIPLINE_META[activeCell.dominantDiscipline].label : "Sesión"} ·{" "}
              {activeCell.minutes} min · Carga {activeCell.load}
            </span>
          ) : (
            <span className="text-subtle">Día de descanso</span>
          )}
        </div>
      )}
    </GlassCard>
  );
}

/**
 * 8-Week Stacked Volume (Calisthenics / MTB / Mobility / Walk) + RPE Load Trend Line.
 */
export function WeeklyVolumeLoadChart({ series }: { series: WeeklyVolumePoint[] }) {
  const [selectedWeek, setSelectedWeek] = useState<string | null>(null);
  const activePoint =
    series.find((s) => s.weekStart === selectedWeek) ?? series[series.length - 1] ?? null;

  const hasData = series.some((s) => s.totalMinutes > 0);
  const maxMin = Math.max(60, ...series.map((s) => s.totalMinutes));
  const maxLoad = Math.max(300, ...series.map((s) => s.totalLoad));

  const viewW = 440;
  const viewH = 172;
  const padTop = 16;
  const padBottom = 26;
  const padX = 14;
  const plotH = viewH - padTop - padBottom;
  const slotW = series.length > 0 ? (viewW - padX * 2) / series.length : 50;
  const barW = Math.min(26, Math.max(14, slotW * 0.48));

  const loadLinePoints = series
    .map((pt, idx) => {
      const cx = padX + idx * slotW + slotW / 2;
      const ratio = Math.max(0, Math.min(1, pt.totalLoad / maxLoad));
      const y = padTop + plotH * (1 - ratio);
      return `${cx.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <GlassCard className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <BarChart3 size={15} className="text-primary-bright shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-ink truncate">
            Volumen y carga semanal (8 semanas)
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-primary" aria-hidden="true" />
            Calistenia
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-info" aria-hidden="true" />
            MTB
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-spiritual" aria-hidden="true" />
            Movilidad
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded-full bg-warning" aria-hidden="true" />
            Carga (min×RPE)
          </span>
        </div>
      </div>

      {!hasData ? (
        <div className="rounded-xl border border-dashed border-line bg-surface-soft/35 p-5 text-center space-y-1">
          <p className="text-xs font-medium text-ink">
            Tu tendencia de volumen y esfuerzo aparecerá aquí al registrar sesiones.
          </p>
          <p className="text-[11px] text-subtle">
            Agrupa minutos de calistenia, MTB y movilidad junto a tu carga semanal acumulada.
          </p>
        </div>
      ) : (
        <>
          <div className="w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${viewW} ${viewH}`}
              role="img"
              aria-label="Volumen semanal por disciplina y carga total de las últimas 8 semanas"
              className="w-full h-44 select-none"
            >
              {[0.25, 0.5, 0.75, 1].map((step) => {
                const y = padTop + plotH * (1 - step);
                return (
                  <line
                    key={step}
                    x1={padX}
                    x2={viewW - padX}
                    y1={y}
                    y2={y}
                    stroke="var(--chart-grid)"
                    strokeWidth="1"
                    strokeDasharray="2 4"
                  />
                );
              })}

              {series.map((pt, idx) => {
                const cx = padX + idx * slotW + slotW / 2;
                const x = cx - barW / 2;
                const isSelected = activePoint?.weekStart === pt.weekStart;
                const segments: { val: number; fill: string }[] = [
                  { val: pt.calisthenicsMin, fill: "var(--primary)" },
                  { val: pt.mtbMin, fill: "var(--info)" },
                  { val: pt.mobilityMin, fill: "var(--spiritual)" },
                  { val: pt.walkMin + pt.otherMin, fill: "var(--text-subtle)" },
                ];

                let cursorY = padTop + plotH;
                return (
                  <g
                    key={pt.weekStart}
                    onClick={() => setSelectedWeek(pt.weekStart)}
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <rect
                        x={cx - slotW * 0.44}
                        y={padTop - 4}
                        width={slotW * 0.88}
                        height={plotH + 8}
                        rx="6"
                        fill="var(--surface-hover)"
                      />
                    )}
                    {segments.map((seg, sIdx) => {
                      if (seg.val <= 0) return null;
                      const h = Math.max(2, (seg.val / maxMin) * plotH);
                      cursorY -= h;
                      return (
                        <rect
                          key={sIdx}
                          x={x}
                          y={cursorY}
                          width={barW}
                          height={h}
                          rx="2.5"
                          fill={seg.fill}
                          opacity={isSelected ? 1 : 0.86}
                        />
                      );
                    })}
                    <text
                      x={cx}
                      y={viewH - 8}
                      textAnchor="middle"
                      fontSize="9"
                      fill={isSelected ? "var(--text)" : "var(--chart-axis)"}
                      fontWeight={isSelected ? "600" : "400"}
                    >
                      {pt.label}
                    </text>
                  </g>
                );
              })}

              {/* Load trend line */}
              <polyline
                fill="none"
                stroke="var(--warning)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={loadLinePoints}
              />
              {series.map((pt, idx) => {
                const cx = padX + idx * slotW + slotW / 2;
                const ratio = Math.max(0, Math.min(1, pt.totalLoad / maxLoad));
                const cy = padTop + plotH * (1 - ratio);
                return (
                  <circle
                    key={`dot-${pt.weekStart}`}
                    cx={cx}
                    cy={cy}
                    r={activePoint?.weekStart === pt.weekStart ? 4 : 2.6}
                    fill="var(--warning)"
                  />
                );
              })}
            </svg>
          </div>

          {activePoint && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-line bg-sunken p-2.5 text-xs">
              <div>
                <p className="text-[10px] text-subtle uppercase">Semana {activePoint.label}</p>
                <p className="font-semibold text-ink">{activePoint.totalMinutes} min · {activePoint.sessions} ses.</p>
              </div>
              <div>
                <p className="text-[10px] text-subtle uppercase">Calistenia</p>
                <p className="font-semibold text-primary-bright">{activePoint.calisthenicsMin} min</p>
              </div>
              <div>
                <p className="text-[10px] text-subtle uppercase">MTB</p>
                <p className="font-semibold text-info">{activePoint.mtbMin} min</p>
              </div>
              <div>
                <p className="text-[10px] text-subtle uppercase">Carga / RPE</p>
                <p className="font-semibold text-warning">
                  {activePoint.totalLoad} · RPE {activePoint.avgRpe || "—"}
                </p>
              </div>
            </div>
          )}
        </>
      )}
    </GlassCard>
  );
}

/**
 * MTB Telemetry Summary Card (last 30d km, elevation, Zone 2 vs Intensity 80/20 ratio).
 */
export function MtbTelemetryCard({ mtb }: { mtb: MtbSummaryMetrics }) {
  return (
    <GlassCard className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bike size={16} className="text-info shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-ink">Telemetría MTB (30 días)</h3>
        </div>
        <span className="tag tag--muted">{mtb.rides30d} salidas</span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-line bg-sunken p-2.5">
          <p className="text-[10px] uppercase tracking-wider text-subtle">Distancia</p>
          <p className="mt-0.5 text-lg font-bold font-mono text-ink">
            {mtb.distanceKm30d}
            <span className="text-xs font-normal text-muted ml-0.5">km</span>
          </p>
        </div>
        <div className="rounded-xl border border-line bg-sunken p-2.5">
          <p className="text-[10px] uppercase tracking-wider text-subtle inline-flex items-center gap-1">
            <Mountain size={10} aria-hidden="true" /> Desnivel
          </p>
          <p className="mt-0.5 text-lg font-bold font-mono text-info">
            +{mtb.elevationM30d}
            <span className="text-xs font-normal text-muted ml-0.5">m</span>
          </p>
        </div>
        <div className="rounded-xl border border-line bg-sunken p-2.5">
          <p className="text-[10px] uppercase tracking-wider text-subtle">Tiempo</p>
          <p className="mt-0.5 text-lg font-bold font-mono text-ink">
            {mtb.minutes30d}
            <span className="text-xs font-normal text-muted ml-0.5">min</span>
          </p>
        </div>
      </div>

      {/* 80/20 Base vs Intensity distribution */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-muted">
          <span>Base Zona 2 ({mtb.zone2SharePct}%)</span>
          <span>Sendero / Intervalos ({mtb.intenseSharePct}%)</span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-sunken border border-line overflow-hidden flex">
          {mtb.rides30d > 0 ? (
            <>
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${mtb.zone2SharePct}%` }}
              />
              <div
                className="h-full bg-warning transition-all"
                style={{ width: `${mtb.intenseSharePct}%` }}
              />
            </>
          ) : (
            <div className="h-full w-full bg-surface-soft/50" />
          )}
        </div>
        <p className="text-[11px] text-subtle">
          {mtb.rides30d === 0
            ? "Registra tu próxima rodada con km y desnivel para seguir tu proporción base/intensidad (ideal ~70–80% Zona 2)."
            : `Última rodada: ${mtb.lastRideDate ?? "—"} · Referencia híbrida saludable: 70–80% base aeróbica, 20–30% intensidad/técnico.`}
        </p>
      </div>
    </GlassCard>
  );
}

/**
 * 14-day Movement & Discipline Balance Chart + asymmetry alerts.
 */
export function BodyBalanceChart({
  balance,
  alerts,
}: {
  balance: BodyBalanceEntry[];
  alerts: string[];
}) {
  const hasAny = balance.some((b) => b.score > 0);
  const colorByKey: Record<BodyBalanceEntry["key"], string> = {
    push: "var(--primary)",
    pull: "var(--primary-bright)",
    legs: "var(--warning)",
    core: "var(--chart-series-1)",
    mtb: "var(--info)",
    mobility: "var(--spiritual)",
  };

  return (
    <GlassCard className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity size={15} className="text-primary-bright shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-ink">Balance corporal (14 días)</h3>
        </div>
        <span className="tag tag--muted">6 patrones</span>
      </div>

      {!hasAny ? (
        <p className="text-xs text-subtle py-2">
          Completa tu primera sesión para ver tu equilibrio entre empuje, tirón, pierna, core, MTB y movilidad.
        </p>
      ) : (
        <div className="space-y-2.5">
          {balance.map((item) => (
            <div key={item.key} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-ink font-medium">{item.label}</span>
                <span className="font-mono text-muted">{item.score} pts</span>
              </div>
              <div className="h-2 rounded-full bg-sunken border border-line overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.max(item.score > 0 ? 8 : 0, item.pct)}%`,
                    background: colorByKey[item.key],
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {alerts.length > 0 && (
        <div className="space-y-1.5 pt-1">
          {alerts.map((alert) => (
            <div
              key={alert}
              className="flex items-start gap-2 rounded-xl border border-warning-line bg-warning-soft px-3 py-2 text-xs text-ink"
            >
              <AlertTriangle size={14} className="text-warning shrink-0 mt-0.5" aria-hidden="true" />
              <span>{alert}</span>
            </div>
          ))}
        </div>
      )}
    </GlassCard>
  );
}

/**
 * 90-day Body Weight Trend SVG Chart + Calisthenics Relative Strength & MTB Climbing Work.
 */
export function WeightTrendChart({
  summary,
  unit,
  onToggleUnit,
}: {
  summary: BodyMetricsSummary;
  unit: WeightUnit;
  onToggleUnit: (next: WeightUnit) => void;
}) {
  const series = summary.series90d;
  const viewW = 400;
  const viewH = 144;
  const padX = 18;
  const padTop = 16;
  const padBottom = 22;
  const plotW = viewW - padX * 2;
  const plotH = viewH - padTop - padBottom;

  const vals = series.map((p) => displayWeightValue(p.weightKg, unit));
  const minVal = vals.length > 0 ? Math.min(...vals) - 1.5 : 0;
  const maxVal = vals.length > 0 ? Math.max(...vals) + 1.5 : 100;
  const span = Math.max(2, maxVal - minVal);

  const coords = series.map((pt, idx) => {
    const x =
      series.length === 1
        ? padX + plotW / 2
        : padX + (idx / (series.length - 1)) * plotW;
    const wDisplay = displayWeightValue(pt.weightKg, unit);
    const avgDisplay = displayWeightValue(pt.rollingAvgKg, unit);
    const y = padTop + plotH * (1 - (wDisplay - minVal) / span);
    const yAvg = padTop + plotH * (1 - (avgDisplay - minVal) / span);
    return { pt, x, y, yAvg, wDisplay };
  });

  const avgPolyline = coords.map((c) => `${c.x.toFixed(1)},${c.yAvg.toFixed(1)}`).join(" ");

  return (
    <GlassCard className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scale size={15} className="text-primary-bright shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-ink">Peso y fuerza relativa</h3>
        </div>
        <div className="inline-flex rounded-lg border border-line bg-sunken p-0.5 text-[11px]">
          {(["lb", "kg"] as WeightUnit[]).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => onToggleUnit(u)}
              className={`rounded-md px-2 py-0.5 font-mono font-semibold transition ${
                unit === u ? "bg-primary text-on-primary" : "text-muted hover:text-ink"
              }`}
            >
              {u}
            </button>
          ))}
        </div>
      </div>

      {/* Top KPI strip */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-line bg-sunken p-2.5">
          <p className="text-[10px] uppercase tracking-wider text-subtle">Actual</p>
          <p className="mt-0.5 text-base font-bold font-mono text-ink">
            {summary.currentWeightKg !== null
              ? formatWeight(summary.currentWeightKg, unit)
              : "—"}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-sunken p-2.5">
          <p className="text-[10px] uppercase tracking-wider text-subtle">Cambio 30d</p>
          <p className="mt-0.5 text-base font-bold font-mono text-primary-bright inline-flex items-center gap-1">
            {summary.delta30dKg !== null ? (
              <>
                {summary.delta30dKg <= 0 ? (
                  <TrendingDown size={13} aria-hidden="true" />
                ) : (
                  <TrendingUp size={13} aria-hidden="true" />
                )}
                {formatWeightDelta(summary.delta30dKg, unit)}
              </>
            ) : (
              "—"
            )}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-sunken p-2.5">
          <p className="text-[10px] uppercase tracking-wider text-subtle">Nivel Calist.</p>
          <p className="mt-0.5 text-base font-bold font-mono text-info">
            N{summary.avgCalisthenicsLevel}
            <span className="text-[10px] font-normal text-muted">/5</span>
          </p>
        </div>
      </div>

      {series.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface-soft/35 p-4 text-center space-y-1">
          <p className="text-xs font-medium text-ink">
            Aún no hay pesajes registrados.
          </p>
          <p className="text-[11px] text-subtle">
            Registra tu peso actual en Hoy o por Colibrí para seguir tu tendencia y trabajo de escalada.
          </p>
        </div>
      ) : (
        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${viewW} ${viewH}`}
            role="img"
            aria-label="Tendencia de peso corporal de los últimos 90 días"
            className="w-full h-36 select-none"
          >
            {[0, 0.5, 1].map((step) => {
              const y = padTop + plotH * (1 - step);
              const val = (minVal + span * step).toFixed(0);
              return (
                <g key={step}>
                  <line
                    x1={padX}
                    x2={viewW - padX}
                    y1={y}
                    y2={y}
                    stroke="var(--chart-grid)"
                    strokeWidth="1"
                    strokeDasharray="2 4"
                  />
                  <text x={padX} y={y - 3} fontSize="8.5" fill="var(--chart-axis)">
                    {val} {unit}
                  </text>
                </g>
              );
            })}

            {coords.length >= 2 && (
              <polyline
                fill="none"
                stroke="var(--primary-bright)"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={avgPolyline}
              />
            )}

            {coords.map((c) => (
              <g key={c.pt.id}>
                <circle cx={c.x} cy={c.y} r="3.4" fill="var(--info)" />
                <title>
                  {c.pt.date}: {c.wDisplay} {unit}
                </title>
              </g>
            ))}

            {coords.length > 0 && (
              <>
                <text x={padX} y={viewH - 6} fontSize="8.5" fill="var(--chart-axis)">
                  {coords[0].pt.date.slice(5)}
                </text>
                <text
                  x={viewW - padX}
                  y={viewH - 6}
                  textAnchor="end"
                  fontSize="8.5"
                  fill="var(--chart-axis)"
                >
                  {coords[coords.length - 1].pt.date.slice(5)}
                </text>
              </>
            )}
          </svg>
        </div>
      )}

      {/* Hybrid linkage: Calisthenics effective tonnage + MTB climbing work */}
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl border border-line bg-sunken px-3 py-2">
          <p className="text-[10px] uppercase text-subtle">Volumen efectivo 14d</p>
          <p className="font-mono font-semibold text-primary-bright">
            {summary.effectiveCalisthenicsTonnage14dKg > 0
              ? `${summary.effectiveCalisthenicsTonnage14dKg.toLocaleString("es-MX")} kg`
              : "—"}
          </p>
          <p className="text-[10px] text-subtle">Calistenia × palanca</p>
        </div>
        <div className="rounded-xl border border-line bg-sunken px-3 py-2">
          <p className="text-[10px] uppercase text-subtle">Trabajo vertical MTB</p>
          <p className="font-mono font-semibold text-info">
            {summary.mtbClimbingWork30dKj > 0
              ? `${summary.mtbClimbingWork30dKj.toLocaleString("es-MX")} kJ`
              : "—"}
          </p>
          <p className="text-[10px] text-subtle">
            {summary.mtbGradientMeterPerKm > 0
              ? `${summary.mtbGradientMeterPerKm} m/km promedio`
              : "Últimos 30 días"}
          </p>
        </div>
      </div>

      {summary.healthAlert && (
        <div className="flex items-start gap-2 rounded-xl border border-warning-line bg-warning-soft px-3 py-2 text-xs text-ink">
          <AlertTriangle size={14} className="text-warning shrink-0 mt-0.5" aria-hidden="true" />
          <span>{summary.healthAlert}</span>
        </div>
      )}

      <p className="text-[11px] text-muted">{summary.insight}</p>
    </GlassCard>
  );
}

/**
 * Race / MTB Competition Readiness & Gap Analysis Card.
 */
export function RaceReadinessCard({
  assessment,
  compact = false,
  onEdit,
}: {
  assessment: RaceReadinessAssessment;
  compact?: boolean;
  onEdit?: () => void;
}) {
  const { goal } = assessment;
  const phaseBadgeClass =
    assessment.phase === "taper"
      ? "bg-warning-soft border-warning-line text-warning"
      : assessment.phase === "specific"
        ? "bg-info-soft border-info-line text-info"
        : "bg-success-soft border-success-line text-primary-bright";

  return (
    <GlassCard className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${phaseBadgeClass}`}
            >
              <Flag size={10} aria-hidden="true" /> {assessment.phaseMeta.shortLabel}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-mono text-muted">
              <CalendarClock size={12} aria-hidden="true" />
              {assessment.daysRemaining === 0
                ? "¡Hoy!"
                : assessment.daysRemaining > 0
                  ? `Faltan ${assessment.daysRemaining} días (${assessment.weeksRemaining} sem)`
                  : "Finalizada"}
            </span>
          </div>
          <h3 className="text-base font-semibold text-ink truncate">{goal.title}</h3>
          <p className="text-xs text-muted">
            {goal.race_date}
            {goal.target_distance_km > 0 ? ` · ${goal.target_distance_km} km` : ""}
            {goal.target_elevation_m > 0 ? ` · +${goal.target_elevation_m} m` : ""}
            {goal.location ? ` · ${goal.location}` : ""}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="text-right">
            <p className="text-[10px] uppercase text-subtle">Preparación</p>
            <p className="text-xl font-bold font-mono text-primary-bright">
              {assessment.readinessScore}
              <span className="text-xs font-normal text-muted">/100</span>
            </p>
          </div>
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="rounded-lg border border-line bg-surface-soft px-2.5 py-1.5 text-xs font-medium text-muted hover:text-ink"
            >
              Ajustar
            </button>
          )}
        </div>
      </div>

      {/* Distance & Elevation gap bars */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-line bg-sunken p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted">Tirada larga (30d)</span>
            <span className="font-mono font-semibold text-ink">
              {assessment.longestRideKm30d} / {goal.target_distance_km} km
            </span>
          </div>
          <div className="h-2 rounded-full bg-surface-soft overflow-hidden">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${Math.min(100, assessment.distanceCoveragePct)}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-line bg-sunken p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted">Desnivel máx. (30d)</span>
            <span className="font-mono font-semibold text-info">
              +{assessment.maxRideElevation30d} / +{goal.target_elevation_m} m
            </span>
          </div>
          <div className="h-2 rounded-full bg-surface-soft overflow-hidden">
            <div
              className="h-full rounded-full bg-info transition-all"
              style={{ width: `${Math.min(100, assessment.elevationCoveragePct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Weekly concrete actions */}
      {!compact && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
            Qué reforzar esta semana ({assessment.phaseMeta.label})
          </p>
          <ul className="space-y-1.5">
            {assessment.weeklyActions.map((act) => (
              <li
                key={act}
                className="flex items-start gap-2 rounded-xl border border-line bg-surface-soft/35 px-3 py-2 text-xs text-ink"
              >
                <CheckCircle2 size={14} className="text-primary-bright shrink-0 mt-0.5" aria-hidden="true" />
                <span>{act}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {compact && assessment.weeklyActions[0] && (
        <p className="text-xs text-ink rounded-xl border border-line bg-surface-soft/35 px-3 py-2">
          <span className="font-semibold text-primary-bright">Enfoque semana:</span>{" "}
          {assessment.weeklyActions[0]}
        </p>
      )}
    </GlassCard>
  );
}
