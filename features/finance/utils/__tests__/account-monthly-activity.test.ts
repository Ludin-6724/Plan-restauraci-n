import { describe, expect, it } from "vitest";
import { computeAccountMonthlyActivity } from "../account-monthly-activity";
import type { FinanceTransaction } from "../../types";

function makeTx(overrides: Partial<FinanceTransaction>): FinanceTransaction {
  return {
    id: overrides.id ?? "tx-1",
    user_id: "u-1",
    tx_type: overrides.tx_type ?? "expense",
    amount: overrides.amount ?? 100,
    currency: overrides.currency ?? "GTQ",
    fx_rate_to_base: 1,
    amount_in_base: overrides.amount ?? 100,
    tx_date: overrides.tx_date ?? "2026-12-20",
    account_id: overrides.account_id ?? null,
    counterparty_account_id: overrides.counterparty_account_id ?? null,
    investment_id: null,
    recurring_item_id: null,
    debt_id: null,
    category_slug: overrides.category_slug ?? "comida",
    merchant: overrides.merchant ?? "",
    description: overrides.description ?? "",
    tags: overrides.tags ?? [],
    source: "MANUAL",
    created_at: "2026-12-20T12:00:00.000Z",
    updated_at: "2026-12-20T12:00:00.000Z",
  };
}

describe("computeAccountMonthlyActivity", () => {
  it("computes inflows, outflows, net delta, and newest-first ordering for a cash account", () => {
    const txs: FinanceTransaction[] = [
      makeTx({
        id: "tx-income",
        tx_type: "income",
        amount: 4000,
        tx_date: "2026-12-01",
        account_id: "acc-cash",
        category_slug: "salario",
        merchant: "Cobro proyecto",
      }),
      makeTx({
        id: "tx-lunch",
        tx_type: "expense",
        amount: 65,
        tx_date: "2026-12-26",
        account_id: "acc-cash",
        category_slug: "comida",
        merchant: "Almuerzo",
      }),
      makeTx({
        id: "tx-shortfall",
        tx_type: "balance_adjustment",
        amount: 35,
        tx_date: "2026-12-24",
        account_id: "acc-cash",
        tags: ["faltante"],
        description: "Ajuste menor",
      }),
      makeTx({
        id: "tx-other-account",
        tx_type: "expense",
        amount: 999,
        tx_date: "2026-12-25",
        account_id: "acc-bank",
        merchant: "Otro gasto",
      }),
    ];

    const summary = computeAccountMonthlyActivity(
      { id: "acc-cash", account_type: "cash", currency: "GTQ" },
      txs,
      "GTQ",
      { USD: 7.75 }
    );

    expect(summary.count).toBe(3);
    expect(summary.inflows).toBe(4000);
    expect(summary.outflows).toBe(100);
    expect(summary.net).toBe(3900);
    expect(summary.entries.map((e) => e.id)).toEqual([
      "tx-lunch",
      "tx-shortfall",
      "tx-income",
    ]);
    expect(summary.entries[0]!.direction).toBe("out");
    expect(summary.entries[2]!.direction).toBe("in");
  });

  it("handles transfers and credit card payments accurately on both source and destination accounts", () => {
    const txs: FinanceTransaction[] = [
      makeTx({
        id: "tx-transfer",
        tx_type: "transfer",
        amount: 1000,
        tx_date: "2026-12-10",
        account_id: "acc-checking",
        counterparty_account_id: "acc-savings",
        description: "Ahorro mensual",
      }),
      makeTx({
        id: "tx-card-pay",
        tx_type: "card_payment",
        amount: 1500,
        tx_date: "2026-12-19",
        account_id: "acc-checking",
        counterparty_account_id: "acc-card",
        description: "Pago BI Visa",
      }),
      makeTx({
        id: "tx-card-spend",
        tx_type: "expense",
        amount: 100,
        currency: "USD",
        tx_date: "2026-12-21",
        account_id: "acc-card",
        merchant: "Amazon",
      }),
    ];

    const checking = computeAccountMonthlyActivity(
      { id: "acc-checking", account_type: "checking", currency: "GTQ" },
      txs,
      "GTQ",
      { USD: 7.75 }
    );
    expect(checking.inflows).toBe(0);
    expect(checking.outflows).toBe(2500);
    expect(checking.net).toBe(-2500);

    const savings = computeAccountMonthlyActivity(
      { id: "acc-savings", account_type: "savings", currency: "GTQ" },
      txs,
      "GTQ",
      { USD: 7.75 }
    );
    expect(savings.inflows).toBe(1000);
    expect(savings.outflows).toBe(0);
    expect(savings.net).toBe(1000);

    const card = computeAccountMonthlyActivity(
      { id: "acc-card", account_type: "credit_card", currency: "GTQ" },
      txs,
      "GTQ",
      { USD: 7.75 }
    );
    expect(card.count).toBe(2);
    expect(card.inflows).toBe(1500); // payment reduces debt
    expect(card.outflows).toBe(775); // $100 converted at 7.75
    expect(card.net).toBe(725);
  });
});
