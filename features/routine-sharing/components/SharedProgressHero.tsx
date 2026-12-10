"use client";

import { useState } from "react";
import { Flame, Handshake } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import { parseLocalDate } from "@/lib/plan-calendar";
import type { DaySummary, Shared14DayCell } from "../types";

function SegmentedRing({
  done,
  total,
  pct,
  label,
  sublabel,
}: {
  done: number;
  total: number;
  pct: number;
  label: string;
  sublabel?: string;
}) {
  const segments = Math.max(1, Math.min(total || 5, 10));
  const filled =
    total > 0 ? Math.min(segments, Math.round((done / total) * segments)) : 0;

  const size = 86;
  const center = size / 2;
  const radius = 34;
  const strokeWidth = 6.5;
  const circumference = 2 * Math.PI * radius;
  const gap = segments > 1 ? 6 : 0;
  const segLen = Math.max(4, circumference / segments - gap);

  return (
    <div className="flex flex-col items-center text-center min-w-0">
      <div className="relative w-[86px] h-[86px]">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
          aria-label={`${label}: ${done} de ${total} (${pct}%)`}
        >
          {Array.from({ length: segments }).map((_, idx) => {
            const active = idx < filled;
            const offset = -(idx * (circumference / segments));
            return (
              <circle
                key={idx}
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={active ? "var(--primary-bright)" : "var(--line)"}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={`${segLen} ${circumference}`}
                strokeDashoffset={offset}
                style={{
                  opacity: active ? 1 : 0.45,
                  transition: "stroke 0.25s ease, opacity 0.25s ease",
                }}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-base font-bold text-ink tabular-nums leading-none">
            {done}/{total}
          </span>
          <span className="text-[10px] text-primary-bright font-medium tabular-nums mt-0.5">
            {pct}%
          </span>
        </div>
      </div>
      <p className="text-xs font-semibold text-ink mt-1.5 truncate max-w-[115px]">{label}</p>
      {sublabel && (
        <p className="text-[10px] text-subtle truncate max-w-[130px]">{sublabel}</p>
      )}
    </div>
  );
}

function formatLastActivity(iso: string | null, nowMs: number): string {
  if (!iso) return "Sin actividad reciente";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "";
  const diffMin = Math.max(0, Math.floor((nowMs - ts) / 60000));
  if (diffMin < 2) return "Activo ahora";
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `Hace ${diffH} h`;
  return `Hace ${Math.floor(diffH / 24)} d`;
}

export function SharedProgressHero({
  myName,
  partnerName,
  myToday,
  partnerToday,
  days14,
  sharedStreak,
  bothCount14,
  partnerLastActivityAt,
  onSelectDate,
}: {
  myName: string;
  partnerName: string;
  myToday: DaySummary;
  partnerToday: DaySummary;
  days14: Shared14DayCell[];
  sharedStreak: number;
  bothCount14: number;
  partnerLastActivityAt: string | null;
  onSelectDate?: (date: string) => void;
}) {
  const [nowMs] = useState(() => Date.now());
  const activityLabel = formatLastActivity(partnerLastActivityAt, nowMs);

  return (
    <GlassCard className="space-y-4 border-primary/35">
      {/* Two face-to-face segmented rings + shared streak center */}
      <div className="grid grid-cols-3 items-center gap-2">
        <SegmentedRing
          done={myToday.done}
          total={myToday.total}
          pct={myToday.pct}
          label={myName}
          sublabel="Hoy"
        />

        <div className="flex flex-col items-center text-center space-y-1 px-1">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-2xl bg-primary/18 border border-primary/40 text-primary-bright">
            {sharedStreak > 0 ? <Flame size={19} /> : <Handshake size={19} />}
          </span>
          <p className="text-lg font-bold text-ink tabular-nums leading-none">
            {sharedStreak} {sharedStreak === 1 ? "día" : "días"}
          </p>
          <p className="text-[10px] uppercase tracking-wider text-primary-bright font-semibold leading-tight">
            Racha juntos
          </p>
        </div>

        <SegmentedRing
          done={partnerToday.done}
          total={partnerToday.total}
          pct={partnerToday.pct}
          label={partnerName}
          sublabel={activityLabel}
        />
      </div>

      {/* 14-day two-row synchronized consistency map */}
      <div className="pt-3 border-t border-line space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-medium text-ink">Últimos 14 días frente a frente</span>
          <span className="text-primary-bright font-medium">
            {bothCount14}/14 días ambos ✓
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex flex-col gap-1.5 text-[10px] text-subtle w-14 shrink-0 pt-3.5">
            <span className="truncate leading-none">Tú</span>
            <span className="truncate leading-none">{partnerName}</span>
          </div>

          <div className="grid grid-cols-14 gap-1 flex-1 min-w-0">
            {days14.map((cell) => {
              const dayNum = parseLocalDate(cell.date).getDate();
              return (
                <button
                  key={cell.date}
                  type="button"
                  onClick={() => onSelectDate?.(cell.date)}
                  title={`${cell.date} · Tú: ${cell.myPct}% · ${partnerName}: ${cell.partnerPct}%`}
                  className={`flex flex-col items-center gap-1 py-1 rounded-lg transition ${
                    cell.bothSolid
                      ? "bg-primary/18 ring-1 ring-primary/40"
                      : "hover:bg-surface-soft/60"
                  }`}
                >
                  <span className="text-[9px] text-subtle tabular-nums leading-none">
                    {dayNum}
                  </span>
                  <span
                    className={`w-2.5 h-2.5 rounded-sm ${
                      cell.mySolid
                        ? "bg-primary-bright"
                        : cell.myPct > 0
                          ? "bg-warning/80"
                          : "bg-line"
                    }`}
                  />
                  <span
                    className={`w-2.5 h-2.5 rounded-sm ${
                      cell.partnerSolid
                        ? "bg-primary-bright"
                        : cell.partnerPct > 0
                          ? "bg-warning/80"
                          : "bg-line"
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </GlassCard>
  );
}
