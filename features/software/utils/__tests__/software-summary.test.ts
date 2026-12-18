import { describe, expect, it } from "vitest";
import type { SoftwareSession, SoftwareWeekly } from "@/lib/types";
import { computeSoftwareSummary, formatMinutesCompact } from "../software-summary";

describe("software-summary", () => {
  const sessions: SoftwareSession[] = [
    { id: "s1", date: "2026-12-10", minutes: 90, deliverable: "Old week", notes: "" },
    { id: "s2", date: "2026-12-14", minutes: 60, deliverable: "Monday block", notes: "" },
    { id: "s3", date: "2026-12-18", minutes: 45, deliverable: "Mobile topbar", notes: "" },
    { id: "s4", date: "2026-12-18", minutes: 30, deliverable: "Quick card", notes: "" },
  ];

  const weekly: SoftwareWeekly[] = [
    { id: "w1", week_start: "2026-12-07", deliverable_text: "Prev goal", done: true },
    { id: "w2", week_start: "2026-12-14", deliverable_text: "Ship Colibrí mobile UX", done: false },
  ];

  it("computes consistent week, today, and total metrics with active weekly goal", () => {
    const res = computeSoftwareSummary(sessions, weekly, "2026-12-18", "2026-12-14");

    expect(res.weekMinutes).toBe(135);
    expect(res.weekSessionCount).toBe(3);
    expect(res.todayMinutes).toBe(75);
    expect(res.totalSessionCount).toBe(4);
    expect(res.activeWeekly?.deliverable_text).toBe("Ship Colibrí mobile UX");
    expect(res.latestSession?.id).toBe("s4");
    expect(res.sortedWeekly[0]?.week_start).toBe("2026-12-14");
  });

  it("handles empty or undefined inputs gracefully", () => {
    const res = computeSoftwareSummary(undefined, undefined, "2026-12-18", "2026-12-14");
    expect(res.weekMinutes).toBe(0);
    expect(res.todayMinutes).toBe(0);
    expect(res.activeWeekly).toBeNull();
    expect(res.latestSession).toBeNull();
  });

  it("formats compact durations cleanly", () => {
    expect(formatMinutesCompact(0)).toBe("0 min");
    expect(formatMinutesCompact(45)).toBe("45 min");
    expect(formatMinutesCompact(60)).toBe("1 h");
    expect(formatMinutesCompact(135)).toBe("2 h 15 m");
  });
});
