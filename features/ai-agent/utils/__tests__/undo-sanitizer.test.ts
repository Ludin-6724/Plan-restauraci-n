import { describe, expect, it } from "vitest";
import {
  calendarEventRestorePatchSchema,
  financeAccountRestorePatchSchema,
  financeDebtRestorePatchSchema,
  financeInvestmentRestorePatchSchema,
  financeReceivableRestorePatchSchema,
  financeRecurringRestorePatchSchema,
  sanitizeUndoPatch,
  tradeSnapshotPatchSchema,
} from "../undo-sanitizer";

describe("undo-sanitizer (C-1 Mass Assignment prevention)", () => {
  it("strips user_id, id, created_at, execution_id, and arbitrary columns in sanitizeUndoPatch", () => {
    const cleanDebt = sanitizeUndoPatch("finance_debts", {
      user_id: "00000000-0000-4000-8000-000000000999",
      id: "00000000-0000-4000-8000-000000000888",
      created_at: "2020-01-01T00:00:00Z",
      execution_id: "injected-exec",
      evil_column: "pwned",
      creditor: "Carlos",
      remaining_balance: 500,
      status: "active",
    });

    expect(cleanDebt).toEqual({
      creditor: "Carlos",
      remaining_balance: 500,
      status: "active",
    });
    expect("user_id" in cleanDebt).toBe(false);
    expect("id" in cleanDebt).toBe(false);
    expect("evil_column" in cleanDebt).toBe(false);
  });

  it("rejects payloads containing user_id or unknown keys in strict Zod schemas", () => {
    expect(
      financeDebtRestorePatchSchema.safeParse({
        creditor: "Ana",
        user_id: "11111111-1111-4111-8111-111111111111",
      }).success
    ).toBe(false);

    expect(
      financeReceivableRestorePatchSchema.safeParse({
        client_name: "Cliente",
        id: "11111111-1111-4111-8111-111111111111",
      }).success
    ).toBe(false);

    expect(
      tradeSnapshotPatchSchema.safeParse({
        status: "OPEN",
        user_id: "11111111-1111-4111-8111-111111111111",
      }).success
    ).toBe(false);

    expect(
      calendarEventRestorePatchSchema.safeParse({
        title: "Reunión",
        reminder_execution_id: "spoofed",
      }).success
    ).toBe(false);

    expect(
      financeAccountRestorePatchSchema.safeParse({
        current_balance: 100,
        user_id: "11111111-1111-4111-8111-111111111111",
      }).success
    ).toBe(false);

    expect(
      financeRecurringRestorePatchSchema.safeParse({
        status: "active",
        user_id: "11111111-1111-4111-8111-111111111111",
      }).success
    ).toBe(false);

    expect(
      financeInvestmentRestorePatchSchema.safeParse({
        current_value: 2500,
        user_id: "11111111-1111-4111-8111-111111111111",
      }).success
    ).toBe(false);
  });

  it("accepts legitimate restore patches produced by executeBosqueOperation", () => {
    expect(
      financeAccountRestorePatchSchema.safeParse({
        current_balance: 1200.5,
        statement_balance: 850,
        available_credit: 4000,
        secondary_balance: 100,
        secondary_statement_balance: 50,
        secondary_available_credit: 900,
        last_paid_cycle_key: "2026-12",
        last_paid_min_cycle_key: "2026-12",
      }).success
    ).toBe(true);

    expect(
      financeReceivableRestorePatchSchema.safeParse({
        client_name: "Acme",
        project_title: "Web App",
        category: "project",
        currency: "GTQ",
        original_amount: 5000,
        received_amount: 2000,
        remaining_amount: 3000,
        expected_date: "2026-12-30",
        status: "partial",
        notes: "",
        collected_at: null,
      }).success
    ).toBe(true);
  });
});
