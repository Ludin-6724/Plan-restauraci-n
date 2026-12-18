import type { SoftwareSession, SoftwareWeekly } from "@/lib/types";

export const DURATION_PRESETS = [30, 45, 60, 90, 120] as const;

export interface SoftwareSummary {
  weekStart: string;
  today: string;
  weekMinutes: number;
  weekSessionCount: number;
  todayMinutes: number;
  totalSessionCount: number;
  activeWeekly: SoftwareWeekly | null;
  latestSession: SoftwareSession | null;
  sortedSessions: SoftwareSession[];
  sortedWeekly: SoftwareWeekly[];
}

/**
 * Pure deterministic summary for Software/Purpose sessions and weekly goals.
 * Shared across Home (`SoftwareQuickCard`) and `/software` so metrics stay identical.
 */
export function computeSoftwareSummary(
  sessionsInput: SoftwareSession[] | undefined,
  weeklyInput: SoftwareWeekly[] | undefined,
  today: string,
  weekStart: string
): SoftwareSummary {
  const sessions = Array.isArray(sessionsInput) ? sessionsInput : [];
  const weeklyList = Array.isArray(weeklyInput) ? weeklyInput : [];

  const sortedSessions = [...sessions].sort(
    (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)
  );
  const sortedWeekly = [...weeklyList].sort((a, b) =>
    b.week_start.localeCompare(a.week_start)
  );

  let weekMinutes = 0;
  let weekSessionCount = 0;
  let todayMinutes = 0;

  for (const s of sessions) {
    const mins = Number.isFinite(s.minutes) && s.minutes > 0 ? s.minutes : 0;
    if (s.date >= weekStart) {
      weekMinutes += mins;
      weekSessionCount += 1;
    }
    if (s.date === today) {
      todayMinutes += mins;
    }
  }

  const activeWeekly = weeklyList.find((w) => w.week_start === weekStart) ?? null;

  return {
    weekStart,
    today,
    weekMinutes,
    weekSessionCount,
    todayMinutes,
    totalSessionCount: sessions.length,
    activeWeekly,
    latestSession: sortedSessions[0] ?? null,
    sortedSessions,
    sortedWeekly,
  };
}

export function formatMinutesCompact(minutes: number): string {
  if (minutes <= 0) return "0 min";
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hrs} h` : `${hrs} h ${rem} m`;
}
