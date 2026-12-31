import { describe, expect, it } from "vitest";
import {
  bucketResponsibilities,
  buildResponsibilityDraftFromJournal,
  formatResponsibilitiesContextLines,
  normalizeResponsibilitySchedule,
} from "../responsibility-buckets";
import type { ResponsibilityItem } from "../../types";
import { parseDiarioTab } from "@/features/diario/constants";

function makeItem(
  overrides: Partial<ResponsibilityItem> & { id: string; title: string }
): ResponsibilityItem {
  return {
    user_id: "00000000-0000-0000-0000-000000000001",
    notes: "",
    horizon: "season",
    due_date: null,
    target_week_start: null,
    target_month: null,
    category: "personal",
    status: "pending",
    source_journal_id: null,
    source_journal_date: null,
    source_journal_block: "",
    source: "DIARIO",
    completed_at: null,
    created_at: "2026-12-31T08:00:00.000Z",
    updated_at: "2026-12-31T08:00:00.000Z",
    ...overrides,
  };
}

describe("responsibility-buckets", () => {
  const TODAY = "2026-12-31"; // Thursday (ISO week 2026-12-28 .. 2027-01-03)

  it("defaults undated responsibilities without horizon to 'season'", () => {
    const normalized = normalizeResponsibilitySchedule({}, TODAY);
    expect(normalized).toEqual({
      horizon: "season",
      dueDate: null,
      targetWeekStart: null,
      targetMonth: null,
    });
  });

  it("anchors 'today', 'week', and 'month' horizons deterministically", () => {
    expect(normalizeResponsibilitySchedule({ horizon: "today" }, TODAY)).toEqual({
      horizon: "today",
      dueDate: "2026-12-31",
      targetWeekStart: "2026-12-28",
      targetMonth: "2026-12",
    });

    expect(normalizeResponsibilitySchedule({ horizon: "week" }, TODAY)).toEqual({
      horizon: "week",
      dueDate: null,
      targetWeekStart: "2026-12-28",
      targetMonth: "2026-12",
    });

    expect(normalizeResponsibilitySchedule({ horizon: "month" }, TODAY)).toEqual({
      horizon: "month",
      dueDate: null,
      targetWeekStart: null,
      targetMonth: "2026-12",
    });
  });

  it("upgrades 'season' horizon when a concrete dueDate is supplied", () => {
    const res = normalizeResponsibilitySchedule(
      { horizon: "season", dueDate: "2027-01-02" },
      TODAY
    );
    expect(res.horizon).toBe("week");
    expect(res.dueDate).toBe("2027-01-02");
    expect(res.targetWeekStart).toBe("2026-12-28");
    expect(res.targetMonth).toBe("2027-01");
  });

  it("buckets overdue, today, week, month, season, upcoming, and completed items accurately", () => {
    const items: ResponsibilityItem[] = [
      makeItem({
        id: "1",
        title: "Cerrar factura pendiente",
        horizon: "today",
        due_date: "2026-12-29",
      }),
      makeItem({
        id: "2",
        title: "Llamar al contador",
        horizon: "today",
        due_date: "2026-12-31",
      }),
      makeItem({
        id: "3",
        title: "Ordenar presupuesto semanal",
        horizon: "week",
        target_week_start: "2026-12-28",
      }),
      makeItem({
        id: "4",
        title: "Revisar metas del mes",
        horizon: "month",
        target_month: "2026-12",
      }),
      makeItem({
        id: "5",
        title: "Caminar con integridad en cada decisión",
        horizon: "season",
      }),
      makeItem({
        id: "6",
        title: "Renovar seguro anual",
        horizon: "month",
        due_date: "2027-02-10",
      }),
      makeItem({
        id: "7",
        title: "Orar en familia",
        horizon: "today",
        due_date: "2026-12-31",
        status: "done",
        completed_at: "2026-12-31T10:00:00.000Z",
      }),
    ];

    const buckets = bucketResponsibilities(items, TODAY);
    expect(buckets.overdue.map((i) => i.id)).toEqual(["1"]);
    expect(buckets.today.map((i) => i.id)).toEqual(["2"]);
    expect(buckets.week.map((i) => i.id)).toEqual(["3"]);
    expect(buckets.month.map((i) => i.id)).toEqual(["4"]);
    expect(buckets.season.map((i) => i.id)).toEqual(["5"]);
    expect(buckets.upcoming.map((i) => i.id)).toEqual(["6"]);
    expect(buckets.completedToday.map((i) => i.id)).toEqual(["7"]);
    expect(buckets.todayTotal).toBe(2);
    expect(buckets.activeTotal).toBe(6);

    const lines = formatResponsibilitiesContextLines(items, TODAY, false).join("\n");
    expect(lines).toContain("OVERDUE");
    expect(lines).toContain("Cerrar factura pendiente");
    expect(lines).toContain("TODAY (hoy 2026-12-31):");
    expect(lines).toContain("Llamar al contador");
    expect(lines).toContain("SEASON (responsabilidades de la temporada");
    expect(lines).toContain("Caminar con integridad en cada decisión");
    expect(lines).toContain("COMPLETED_TODAY:");
  });

  it("pre-fills responsibility drafts cleanly from journal blocks with sensible default horizons", () => {
    const entry = {
      date: TODAY,
      title: "Cierre de año con integridad",
      gracias: "Gracias por guardar mi vida",
      verdad: "Dios me ayuda a cambiar por fe",
      manana_hare: "Hablar con honestidad y hacer mi plan semanal.",
      reflection: "## Reflexión\n\nQuiero vivir con integridad radical esta temporada.",
      weekly_notes: "Revisar todos mis pendientes antes del domingo.",
    };

    const fromManana = buildResponsibilityDraftFromJournal(entry, "manana_hare");
    expect(fromManana.suggestedHorizon).toBe("today");
    expect(fromManana.title).toContain("Hablar con honestidad");

    const fromWeekly = buildResponsibilityDraftFromJournal(entry, "weekly_notes");
    expect(fromWeekly.suggestedHorizon).toBe("week");
    expect(fromWeekly.title).toContain("Revisar todos mis pendientes");

    const fromReflection = buildResponsibilityDraftFromJournal(entry, "reflection");
    expect(fromReflection.suggestedHorizon).toBe("season");
    expect(fromReflection.title).toContain("Reflexión");
  });

  it("strips centered HTML heading tags like <h2 align=\"center\"> and skips starter headings", () => {
    const entry = {
      date: TODAY,
      title: "",
      gracias: "",
      verdad: "",
      manana_hare: "",
      reflection:
        '<h2 align="center">Dónde vi la gracia de Dios hoy</h2>\n\nLa verdad es que hoy quiero caminar con integridad.',
      weekly_notes: "",
    };

    const draft = buildResponsibilityDraftFromJournal(entry, "reflection");
    expect(draft.title).not.toContain("<h2");
    expect(draft.title).not.toContain("</h2>");
    expect(draft.title).toBe("La verdad es que hoy quiero caminar con integridad");
    expect(draft.notes).not.toContain("<h2");
    expect(draft.notes).toContain("Dónde vi la gracia de Dios hoy");
    expect(draft.notes).toContain("La verdad es que hoy quiero caminar con integridad.");
  });

  it("parses 'hacer' and 'pendientes' journal tabs cleanly", () => {
    expect(parseDiarioTab("hacer")).toBe("hacer");
    expect(parseDiarioTab("pendientes")).toBe("hacer");
    expect(parseDiarioTab("archivo")).toBe("archivo");
    expect(parseDiarioTab(undefined)).toBe("escribir");
  });
});
