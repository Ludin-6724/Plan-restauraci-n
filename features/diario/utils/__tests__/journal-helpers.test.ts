import { describe, expect, it } from "vitest";
import type { JournalEntry, SermonIdea } from "@/lib/types";
import { parseDiarioDate, parseDiarioTab } from "../../constants";
import {
  buildSermonDraftFromJournal,
  buildWeekRibbon,
  computeJournalStreak,
  filterJournalEntries,
  groupEntriesByMonth,
  hasJournalContent,
  indexIdeasByJournal,
  shiftJournalDate,
} from "../journal-helpers";

const makeEntry = (overrides: Partial<JournalEntry> & { date: string }): JournalEntry => ({
  id: `j-${overrides.date}`,
  gracias: "",
  verdad: "",
  manana_hare: "",
  weekly_notes: "",
  title: "",
  mood: "",
  reflection: "",
  pinned: false,
  ...overrides,
});

const makeIdea = (overrides: Partial<SermonIdea> & { id: string; title: string }): SermonIdea => ({
  book_key: "",
  chapter: 1,
  verse_start: null,
  verse_end: null,
  content: "",
  status: "seed",
  created_at: "2026-12-22T10:00:00Z",
  updated_at: "2026-12-22T10:00:00Z",
  source_journal_id: null,
  source_journal_date: null,
  ...overrides,
});

describe("diario URL parsers", () => {
  it("parses valid tabs and falls back to escribir", () => {
    expect(parseDiarioTab("archivo")).toBe("archivo");
    expect(parseDiarioTab("escribir")).toBe("escribir");
    expect(parseDiarioTab("other")).toBe("escribir");
    expect(parseDiarioTab(undefined)).toBe("escribir");
  });

  it("parses valid YYYY-MM-DD dates and falls back cleanly", () => {
    expect(parseDiarioDate("2026-12-20", "2026-12-22")).toBe("2026-12-20");
    expect(parseDiarioDate(" 2026-12-19 ", "2026-12-22")).toBe("2026-12-19");
    expect(parseDiarioDate("not-a-date", "2026-12-22")).toBe("2026-12-22");
    expect(parseDiarioDate(null, "2026-12-22")).toBe("2026-12-22");
  });
});

describe("hasJournalContent", () => {
  it("detects content in classic pillars, title, or reflection", () => {
    expect(hasJournalContent(null)).toBe(false);
    expect(hasJournalContent(makeEntry({ date: "2026-12-22", mood: "paz", pinned: true }))).toBe(false);
    expect(hasJournalContent(makeEntry({ date: "2026-12-22", gracias: "Familia" }))).toBe(true);
    expect(hasJournalContent(makeEntry({ date: "2026-12-22", reflection: "## Oración" }))).toBe(true);
    expect(hasJournalContent(makeEntry({ date: "2026-12-22", title: "Día de paz" }))).toBe(true);
  });
});

describe("computeJournalStreak", () => {
  it("counts consecutive days anchored on today or yesterday", () => {
    const entries = [
      makeEntry({ date: "2026-12-22", gracias: "Hoy" }),
      makeEntry({ date: "2026-12-21", verdad: "Ayer" }),
      makeEntry({ date: "2026-12-20", reflection: "Antier" }),
      makeEntry({ date: "2026-12-18", gracias: "Antes del salto" }),
      makeEntry({ date: "2026-12-19" }), // empty entry should not count
    ];
    expect(computeJournalStreak(entries, "2026-12-22")).toEqual({
      currentStreak: 3,
      totalDays: 4,
    });
  });

  it("keeps streak alive when yesterday was written even if today is not yet written", () => {
    const entries = [
      makeEntry({ date: "2026-12-21", gracias: "Ayer" }),
      makeEntry({ date: "2026-12-20", gracias: "Antier" }),
    ];
    expect(computeJournalStreak(entries, "2026-12-22")).toEqual({
      currentStreak: 2,
      totalDays: 2,
    });
  });

  it("returns 0 streak when neither today nor yesterday has content", () => {
    const entries = [makeEntry({ date: "2026-12-15", gracias: "Hace días" })];
    expect(computeJournalStreak(entries, "2026-12-22")).toEqual({
      currentStreak: 0,
      totalDays: 1,
    });
  });
});

describe("buildWeekRibbon and shiftJournalDate", () => {
  it("builds a 7-day strip ending on today when selectedDate is recent", () => {
    const entries = [
      makeEntry({ date: "2026-12-22", gracias: "Hoy", pinned: true }),
      makeEntry({ date: "2026-12-20", verdad: "Fe" }),
    ];
    const ideasByDate = new Map([
      ["2026-12-20", [makeIdea({ id: "i1", title: "Fe viva", source_journal_date: "2026-12-20" })]],
    ]);
    const ribbon = buildWeekRibbon("2026-12-22", "2026-12-22", entries, ideasByDate);

    expect(ribbon).toHaveLength(7);
    expect(ribbon[0]!.date).toBe("2026-12-16");
    expect(ribbon[6]!.date).toBe("2026-12-22");
    expect(ribbon[6]!.isToday).toBe(true);
    expect(ribbon[6]!.hasEntry).toBe(true);
    expect(ribbon[6]!.pinned).toBe(true);
    expect(ribbon[4]!.date).toBe("2026-12-20");
    expect(ribbon[4]!.hasIdea).toBe(true);
  });

  it("centers window around older dates without exceeding today", () => {
    const ribbon = buildWeekRibbon("2026-12-10", "2026-12-22", [], new Map());
    expect(ribbon).toHaveLength(7);
    expect(ribbon[0]!.date).toBe("2026-12-07");
    expect(ribbon[6]!.date).toBe("2026-12-13");
  });

  it("clamps shiftJournalDate so it never goes past maxDate", () => {
    expect(shiftJournalDate("2026-12-22", -1, "2026-12-22")).toBe("2026-12-21");
    expect(shiftJournalDate("2026-12-22", 2, "2026-12-22")).toBe("2026-12-22");
  });
});

describe("indexIdeasByJournal", () => {
  it("groups ideas by source_journal_date or resolves via source_journal_id", () => {
    const entries = [
      makeEntry({ id: "uuid-1", date: "2026-12-20", verdad: "Gracia" }),
      makeEntry({ id: "uuid-2", date: "2026-12-22", verdad: "Paz" }),
    ];
    const ideas = [
      makeIdea({
        id: "a",
        title: "Por fecha",
        source_journal_date: "2026-12-22",
        updated_at: "2026-12-22T09:00:00Z",
      }),
      makeIdea({
        id: "b",
        title: "Más reciente",
        source_journal_date: "2026-12-22",
        updated_at: "2026-12-22T18:00:00Z",
      }),
      makeIdea({
        id: "c",
        title: "Solo por ID",
        source_journal_id: "uuid-1",
        source_journal_date: null,
      }),
      makeIdea({ id: "d", title: "De pasaje sin diario", book_key: "efesios" }),
    ];

    const map = indexIdeasByJournal(ideas, entries);
    expect(map.get("2026-12-22")?.map((i) => i.id)).toEqual(["b", "a"]);
    expect(map.get("2026-12-20")?.map((i) => i.id)).toEqual(["c"]);
    expect(map.size).toBe(2);
  });
});

describe("filterJournalEntries and groupEntriesByMonth", () => {
  const entries = [
    makeEntry({
      date: "2026-12-22",
      title: "Paz en la tormenta",
      mood: "paz",
      verdad: "Dios tiene el control",
      pinned: true,
    }),
    makeEntry({
      date: "2026-12-10",
      mood: "agradecido",
      gracias: "Conversación honesta",
      reflection: "Hoy comprendí la restauración del corazón.",
    }),
    makeEntry({
      date: "2026-11-28",
      mood: "cansado",
      gracias: "Descanso en familia",
    }),
    makeEntry({ date: "2026-12-21" }), // empty
  ];

  const ideasByDate = new Map([
    ["2026-12-10", [makeIdea({ id: "idea-1", title: "Restauración interior", source_journal_date: "2026-12-10" })]],
  ]);

  it("filters by accent-insensitive query, mood, pinned, and linked ideas", () => {
    expect(
      filterJournalEntries(entries, ideasByDate, {
        query: "restauracion",
        mood: "all",
        onlyPinned: false,
        onlyWithIdeas: false,
      }).map((e) => e.date)
    ).toEqual(["2026-12-10"]);

    expect(
      filterJournalEntries(entries, ideasByDate, {
        query: "",
        mood: "paz",
        onlyPinned: true,
        onlyWithIdeas: false,
      }).map((e) => e.date)
    ).toEqual(["2026-12-22"]);

    expect(
      filterJournalEntries(entries, ideasByDate, {
        query: "",
        mood: "all",
        onlyPinned: false,
        onlyWithIdeas: true,
      }).map((e) => e.date)
    ).toEqual(["2026-12-10"]);
  });

  it("groups entries by month preserving descending order", () => {
    const filtered = filterJournalEntries(entries, ideasByDate, {
      query: "",
      mood: "all",
      onlyPinned: false,
      onlyWithIdeas: false,
    });
    const groups = groupEntriesByMonth(filtered);
    expect(groups.map((g) => g.monthKey)).toEqual(["2026-12", "2026-11"]);
    expect(groups[0]!.entries.map((e) => e.date)).toEqual(["2026-12-22", "2026-12-10"]);
    expect(groups[1]!.entries.map((e) => e.date)).toEqual(["2026-11-28"]);
  });
});

describe("buildSermonDraftFromJournal", () => {
  const sample = makeEntry({
    date: "2026-12-22",
    title: "Soltar el control",
    gracias: "Pude descansar sin ansiedad.",
    verdad: "Mi valor no depende de mi desempeño.",
    manana_hare: "Orar antes de abrir el teléfono.",
    reflection: "## Lo que aprendí\nSoltar el control abre espacio a la gracia.",
    weekly_notes: "Semana de menos prisa y más silencio.",
  });

  it("builds a full-day seed using the entry title and all rich sections", () => {
    const draft = buildSermonDraftFromJournal(sample, "all");
    expect(draft.title).toBe("Soltar el control");
    expect(draft.content).toContain("Nacida en mi diario");
    expect(draft.content).toContain("> Mi valor no depende de mi desempeño.");
    expect(draft.content).toContain("> Pude descansar sin ansiedad.");
    expect(draft.content).toContain("## Reflexión del diario");
    expect(draft.content).toContain("## Idea central para predicar");
  });

  it("builds a focused seed when a single pillar is chosen", () => {
    const draft = buildSermonDraftFromJournal(sample, "verdad");
    expect(draft.title).toBe("Mi valor no depende de mi desempeño");
    expect(draft.content).toContain("> Mi valor no depende de mi desempeño.");
    expect(draft.content).not.toContain("Pude descansar sin ansiedad.");
  });
});
