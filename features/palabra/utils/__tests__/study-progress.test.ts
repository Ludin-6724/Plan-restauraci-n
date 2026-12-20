import { describe, expect, it } from "vitest";
import type { ScriptureLog } from "@/lib/types";
import {
  markScriptureStudiedIn,
  meaningfulLength,
  parseStudyPassageKey,
  shouldMarkStudied,
  studyPassageKey,
} from "../study-progress";

const makeId = () => "new-id";

describe("shouldMarkStudied", () => {
  it("ignores markdown syntax when measuring note length", () => {
    expect(meaningfulLength("## \n- \n> **")).toBe(0);
    expect(shouldMarkStudied({ noteText: "## Título\n- a" })).toBe(false);
  });

  it("marks once the note has enough meaningful characters", () => {
    expect(shouldMarkStudied({ noteText: "Dios me habló sobre la gracia hoy" })).toBe(true);
  });

  it("marks on verse activity regardless of note length", () => {
    expect(shouldMarkStudied({ noteText: "", hasVerseActivity: true })).toBe(true);
  });
});

describe("markScriptureStudiedIn", () => {
  it("creates a done log for the day when none exists", () => {
    const next = markScriptureStudiedIn([], "2026-12-20", "study:efesios:2", makeId);
    expect(next).toEqual([
      { id: "new-id", date: "2026-12-20", passage_key: "study:efesios:2", done: true, highlight_phrase: "" },
    ]);
  });

  it("keeps the existing phrase and passage when marking an undone log", () => {
    const logs: ScriptureLog[] = [
      { id: "a", date: "2026-12-20", passage_key: "salmo-23", done: false, highlight_phrase: "El Señor es mi pastor" },
    ];
    const next = markScriptureStudiedIn(logs, "2026-12-20", "study:efesios:2", makeId);
    expect(next[0]).toEqual({ ...logs[0], done: true });
  });

  it("is idempotent when the day is already done", () => {
    const logs: ScriptureLog[] = [
      { id: "a", date: "2026-12-20", passage_key: "salmo-23", done: true, highlight_phrase: "" },
    ];
    expect(markScriptureStudiedIn(logs, "2026-12-20", "study:efesios:2", makeId)).toBe(logs);
  });
});

describe("study passage keys", () => {
  it("round-trips book and chapter", () => {
    expect(parseStudyPassageKey(studyPassageKey("1-corintios", 13))).toEqual({ bookKey: "1-corintios", chapter: 13 });
  });

  it("rejects non-study keys", () => {
    expect(parseStudyPassageKey("salmo-23")).toBeNull();
    expect(parseStudyPassageKey("study:efesios:x")).toBeNull();
  });
});
