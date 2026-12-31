import { describe, expect, it } from "vitest";
import {
  buildResponsibilityCalendarItems,
  mergeCalendarWithResponsibilities,
  selectUnscheduledHorizonResponsibilities,
} from "../responsibilities-calendar-overlay";
import type { ResponsibilityItem } from "@/features/responsibilities/types";
import type { CalendarEvent } from "../../types";

function makeResp(
  overrides: Partial<ResponsibilityItem> & { id: string; title: string }
): ResponsibilityItem {
  return {
    user_id: "u1",
    notes: "",
    horizon: "season",
    due_date: null,
    target_week_start: null,
    target_month: null,
    category: "personal",
    status: "pending",
    source_journal_id: null,
    source_journal_date: "2026-12-31",
    source_journal_block: "reflection",
    source: "DIARIO",
    completed_at: null,
    created_at: "2026-12-31T08:00:00.000Z",
    updated_at: "2026-12-31T08:00:00.000Z",
    ...overrides,
  };
}

describe("responsibilities-calendar-overlay", () => {
  const TODAY = "2026-12-31";

  it("projects dated responsibilities onto calendar days and excludes undated items from day cells", () => {
    const items: ResponsibilityItem[] = [
      makeResp({
        id: "r-dated",
        title: "Enviar propuesta al cliente",
        horizon: "today",
        due_date: "2026-12-31",
        category: "empresa",
      }),
      makeResp({
        id: "r-season",
        title: "Practicar integridad diaria",
        horizon: "season",
        due_date: null,
        category: "espiritual",
      }),
      makeResp({
        id: "r-out",
        title: "Fuera de rango",
        horizon: "month",
        due_date: "2027-06-01",
      }),
    ];

    const projected = buildResponsibilityCalendarItems(
      items,
      "2026-12-01",
      "2027-01-31",
      TODAY
    );

    expect(projected).toHaveLength(1);
    expect(projected[0]!.event.id).toBe("resp-proj:r-dated");
    expect(projected[0]!.event.all_day).toBe(true);
    expect(projected[0]!.event.category).toBe("empresa");
    expect(projected[0]!.meta.responsibilityId).toBe("r-dated");
    expect(projected[0]!.meta.sourceJournalDate).toBe("2026-12-31");

    const baseEvents: CalendarEvent[] = [];
    const merged = mergeCalendarWithResponsibilities(baseEvents, projected);
    expect(merged.mergedEvents).toHaveLength(1);
    expect(merged.responsibilityMetaByEventId["resp-proj:r-dated"]?.horizon).toBe(
      "today"
    );
  });

  it("groups undated week, month, season, and overdue responsibilities for the Season panel", () => {
    const items: ResponsibilityItem[] = [
      makeResp({
        id: "r-overdue",
        title: "Llamar al banco",
        horizon: "today",
        due_date: "2026-12-28",
      }),
      makeResp({
        id: "r-week",
        title: "Limpiar escritorio",
        horizon: "week",
        target_week_start: "2026-12-28",
      }),
      makeResp({
        id: "r-month",
        title: "Ordenar facturas del mes",
        horizon: "month",
        target_month: "2026-12",
      }),
      makeResp({
        id: "r-season",
        title: "Cultivar paz y gratitud",
        horizon: "season",
      }),
      makeResp({
        id: "r-done",
        title: "Ya hecha",
        horizon: "season",
        status: "done",
      }),
    ];

    const grouped = selectUnscheduledHorizonResponsibilities(items, {
      anchorDateYmd: TODAY,
      todayYmd: TODAY,
    });

    expect(grouped.overdue.map((r) => r.id)).toEqual(["r-overdue"]);
    expect(grouped.week.map((r) => r.id)).toEqual(["r-week"]);
    expect(grouped.month.map((r) => r.id)).toEqual(["r-month"]);
    expect(grouped.season.map((r) => r.id)).toEqual(["r-season"]);
    expect(grouped.totalCount).toBe(4);
  });
});
