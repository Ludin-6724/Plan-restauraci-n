"use client";

import { Check, Circle, Minus, Flame } from "lucide-react";
import type { ItemStatus } from "@/lib/types";
import { parseLocalDate } from "@/lib/plan-calendar";
import type { DaySummary } from "../types";

const SHORT_DAYS = ["D", "L", "M", "X", "J", "V", "S"];

export function RoutineStatusIcon({ status }: { status: ItemStatus }) {
  if (status === "done") return <Check className="text-primary-bright shrink-0" size={18} />;
  if (status === "partial") return <Minus className="text-warning shrink-0" size={18} />;
  if (status === "skipped") return <Circle className="text-subtle shrink-0 opacity-40" size={18} />;
  return <Circle className="text-subtle shrink-0" size={18} />;
}

export function statusLabelEs(status: ItemStatus): string {
  switch (status) {
    case "done":
      return "Hecho";
    case "partial":
      return "Parcial";
    case "skipped":
      return "Omitido";
    default:
      return "Pendiente";
  }
}

export function SevenDayStrip({
  week,
  selectedDate,
  onSelectDate,
  streak,
}: {
  week: DaySummary[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
  streak: number;
}) {
  return (
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <div className="flex items-center gap-1.5">
        {week.map((day) => {
          const d = parseLocalDate(day.date);
          const dayLetter = SHORT_DAYS[d.getDay()];
          const dayNum = d.getDate();
          const active = day.date === selectedDate;
          const solid = day.total > 0 && day.pct >= 70;
          const partial = day.total > 0 && day.pct > 0 && day.pct < 70;

          return (
            <button
              key={day.date}
              type="button"
              onClick={() => onSelectDate(day.date)}
              title={`${day.date}: ${day.done}/${day.total} (${day.pct}%)`}
              className={`flex flex-col items-center justify-center w-9 py-1.5 rounded-xl border text-[11px] transition ${
                active
                  ? "border-primary-bright bg-primary/20 text-ink font-semibold"
                  : solid
                    ? "border-primary/40 bg-primary/10 text-ink"
                    : partial
                      ? "border-warning/40 bg-warning/10 text-muted"
                      : "border-line bg-surface-soft/50 text-subtle hover:text-ink"
              }`}
            >
              <span className="text-[10px] leading-none opacity-80">{dayLetter}</span>
              <span className="mt-0.5 leading-none">{dayNum}</span>
            </button>
          );
        })}
      </div>

      {streak > 0 && (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-primary/15 text-primary-bright border border-primary/30">
          <Flame size={13} />
          {streak} {streak === 1 ? "día" : "días"}
        </span>
      )}
    </div>
  );
}
