import { describe, expect, it } from "vitest";
import { createInitialData } from "@/lib/storage";
import { computeDailyScore, findPreviousDayScore } from "@/lib/scoring";
import { scoresForLastDays } from "@/lib/home-insights";

describe("scoring and sync integrity", () => {
  it("finds the most recent prior day score rather than the oldest stored score", () => {
    const scores = [
      { date: "2026-11-10", score: 25, delta: 0, breakdown: {}, reasons_up: [], reasons_down: [] },
      { date: "2026-12-18", score: 62, delta: 37, breakdown: {}, reasons_up: [], reasons_down: [] },
      { date: "2026-12-19", score: 84, delta: 22, breakdown: {}, reasons_up: [], reasons_down: [] },
      { date: "2026-12-20", score: 90, delta: 6, breakdown: {}, reasons_up: [], reasons_down: [] },
    ];
    expect(findPreviousDayScore(scores, "2026-12-20")).toBe(84);
    expect(findPreviousDayScore(scores, "2026-11-10")).toBeNull();
  });

  it("credits lecturas score when a book_note was written today", () => {
    const data = createInitialData();
    const today = "2026-12-20";
    data.book_notes = [
      {
        id: "note-1",
        book_id: "book-1",
        content: "La disciplina constante vence al impulso.",
        created_at: `${today}T15:30:00.000Z`,
      },
    ];

    const score = computeDailyScore(data, today, null);
    expect(score.breakdown.lecturas).toBe(1);
    expect(score.reasons_up).toContain("Anotaste avance de lectura");
  });

  it("recomputes today live in scoresForLastDays even when a stale cached score exists", () => {
    const data = createInitialData();
    const today = "2026-12-20";
    data.daily_scores = [
      {
        date: "2026-12-19",
        score: 70,
        delta: 0,
        breakdown: { rutina: 1 },
        reasons_up: [],
        reasons_down: [],
      },
      {
        date: today,
        score: 0,
        delta: -70,
        breakdown: { diario: 0 },
        reasons_up: [],
        reasons_down: ["stale"],
      },
    ];
    data.journal_entries = [
      {
        id: "j-1",
        date: today,
        gracias: "Gracias por este día",
        verdad: "Camino en paz",
        manana_hare: "Enfoque temprano",
        weekly_notes: "",
      },
    ];

    const series = scoresForLastDays(data, 2, today);
    expect(series).toHaveLength(2);
    expect(series[0]!.score).toBe(70);
    expect(series[1]!.date).toBe(today);
    expect(series[1]!.breakdown.diario).toBe(1);
    expect(series[1]!.score).toBeGreaterThan(0);
    expect(series[1]!.delta).toBe(series[1]!.score - 70);
  });
});
