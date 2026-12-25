import { describe, expect, it } from "vitest";
import {
  buildWeeklyRecurringDigest,
  getWeekdayFromYmd,
} from "../weekly-digest";
import type { FinanceRecurringItem } from "../../types";

function makeRec(overrides: Partial<FinanceRecurringItem>): FinanceRecurringItem {
  return {
    id: "rec-1",
    user_id: "user-1",
    account_id: null,
    kind: "bill",
    name: "Alquiler",
    amount: 3500,
    amount_mode: "fixed",
    last_paid_amount: null,
    currency: "GTQ",
    category_slug: "vivienda",
    frequency: "monthly",
    billing_day: 1,
    next_due_date: "2026-12-28",
    reminder_days_before: [1, 0],
    auto_log: false,
    total_installments: null,
    paid_installments: 0,
    last_paid_date: null,
    notes: "",
    status: "active",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

describe("weekly recurring digest builder", () => {
  it("computes weekday consistently from YYYY-MM-DD (Monday = 1, Sunday = 0)", () => {
    expect(getWeekdayFromYmd("2026-12-28")).toBe(1); // Monday
    expect(getWeekdayFromYmd("2026-12-27")).toBe(0); // Sunday
    expect(getWeekdayFromYmd("2027-01-03")).toBe(0); // Sunday
  });

  it("returns null when no active outgoing recurring bills fall in the next 7 days", () => {
    const digest = buildWeeklyRecurringDigest({
      localDate: "2026-12-28",
      recurringItems: [
        makeRec({ id: "future", next_due_date: "2027-01-05" }), // 8 days out
        makeRec({ id: "paused", status: "paused", next_due_date: "2026-12-29" }),
        makeRec({ id: "income", kind: "income", next_due_date: "2026-12-30" }),
      ],
      baseCurrency: "GTQ",
      fxRates: { USD: 7.75 },
    });

    expect(digest).toBeNull();
  });

  it("summarizes fixed and variable bills scheduled Mon-Sun in chronological order", () => {
    const digest = buildWeeklyRecurringDigest({
      localDate: "2026-12-28", // Monday
      recurringItems: [
        makeRec({
          id: "elec",
          name: "Energía eléctrica",
          amount: null,
          amount_mode: "variable",
          last_paid_amount: null,
          next_due_date: "2027-01-01", // Friday (+4d)
        }),
        makeRec({
          id: "rent",
          name: "Alquiler",
          amount: 3500,
          amount_mode: "fixed",
          next_due_date: "2026-12-28", // Monday (+0d)
        }),
        makeRec({
          id: "vercel",
          name: "Vercel",
          kind: "subscription",
          amount: 20,
          currency: "USD",
          amount_mode: "fixed",
          next_due_date: "2026-12-30", // Wednesday (+2d)
        }),
        makeRec({
          id: "next-week",
          name: "Internet",
          amount: 300,
          next_due_date: "2027-01-04", // Next Monday (+7d, excluded)
        }),
      ],
      baseCurrency: "GTQ",
      fxRates: { USD: 7.75 },
    });

    expect(digest).not.toBeNull();
    expect(digest!.title).toBe("📅 3 cobros programados esta semana");
    expect(digest!.itemCount).toBe(3);
    expect(digest!.fixedCount).toBe(2);
    expect(digest!.variableCount).toBe(1);
    expect(digest!.fixedTotalInBase).toBe(3655); // 3500 + 20*7.75
    expect(digest!.body).toContain("Lun 28: Alquiler");
    expect(digest!.body).toContain("Mié 30: Vercel");
    expect(digest!.body).toContain("Vie 1: Energía eléctrica (variable)");
    expect(digest!.body).toContain("1 variable por confirmar");
    expect(digest!.body).not.toContain("Internet");
    expect(digest!.actionUrl).toBe("/finanzas?ritual=cierre-semanal");
  });
});
