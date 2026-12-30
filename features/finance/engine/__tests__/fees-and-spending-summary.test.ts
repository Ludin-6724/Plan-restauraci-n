import { describe, expect, it } from "vitest";
import {
  buildFeesAndSpendingSummary,
  formatFeesAndSpendingContextLines,
} from "../fees-and-spending-summary";
import type { FinanceCategoryRow } from "../../types";

const SAMPLE_CATEGORIES: FinanceCategoryRow[] = [
  {
    id: "c1",
    user_id: "u1",
    slug: "impuestos_comisiones",
    name: "Impuestos y comisiones",
    kind: "expense",
    monthly_budget: null,
    is_archived: false,
  },
  {
    id: "c2",
    user_id: "u1",
    slug: "comida",
    name: "Comida",
    kind: "expense",
    monthly_budget: null,
    is_archived: false,
  },
  {
    id: "c3",
    user_id: "u1",
    slug: "suscripciones",
    name: "Suscripciones",
    kind: "expense",
    monthly_budget: null,
    is_archived: false,
  },
];

describe("fees-and-spending-summary", () => {
  it("breaks down itemized Recurrente gateway, FEL INFILE, SAT taxes, and legacy combined entries across month and YTD", () => {
    const summary = buildFeesAndSpendingSummary({
      currentMonth: "2026-12",
      categories: SAMPLE_CATEGORIES,
      ytdExpenses: [
        // Current month itemized Recurrente + FEL INFILE
        {
          tx_date: "2026-12-29",
          amount_in_base: 13.25,
          category_slug: "impuestos_comisiones",
          merchant: "Comisión pasarela Recurrente",
          description: "Comisión pasarela tarjeta (Recurrente) · Granja La Bendición",
          tags: ["recurrente", "comision", "pasarela", "fee_event:ev1", "fee_kind:gateway"],
        },
        {
          tx_date: "2026-12-29",
          amount_in_base: 0.25,
          category_slug: "impuestos_comisiones",
          merchant: "Certificación FEL INFILE",
          description: "Certificación factura FEL INFILE · Granja La Bendición",
          tags: ["infile", "fel", "comision", "certificador", "fee_event:ev1", "fee_kind:fel"],
        },
        // Prior month legacy combined Recurrente + FEL INFILE entry
        {
          tx_date: "2026-11-28",
          amount_in_base: 13.5,
          category_slug: "impuestos_comisiones",
          merchant: "Comisión Recurrente + FEL INFILE",
          description: "Recurrente Q13.25 + FEL INFILE Q0.25 · Cliente Anterior",
          tags: ["recurrente", "comision", "infile", "fel", "fee_event:ev0"],
        },
        // Prior month SAT tax payment
        {
          tx_date: "2026-11-30",
          amount_in_base: 12.5,
          category_slug: "impuestos_comisiones",
          merchant: "SAT Guatemala",
          description: "Pago declaración impuestos SAT · Noviembre 2026",
          tags: ["sat", "impuesto", "declaracion"],
        },
        // Regular non-fee expenses
        {
          tx_date: "2026-12-10",
          amount_in_base: 420,
          category_slug: "comida",
          merchant: "Almuerzos",
          tags: [],
        },
        {
          tx_date: "2026-10-05",
          amount_in_base: 295,
          category_slug: "suscripciones",
          merchant: "Internet",
          tags: [],
        },
      ],
    });

    expect(summary.monthFees.totalInBase).toBe(13.5);
    expect(summary.monthFees.recurrenteGatewayInBase).toBe(13.25);
    expect(summary.monthFees.infileFelInBase).toBe(0.25);
    expect(summary.monthFees.satTaxesInBase).toBe(0);

    expect(summary.ytdFees.totalInBase).toBe(39.5);
    expect(summary.ytdFees.recurrenteGatewayInBase).toBe(26.5);
    expect(summary.ytdFees.recurrenteGatewayCount).toBe(2);
    expect(summary.ytdFees.infileFelInBase).toBe(0.5);
    expect(summary.ytdFees.infileFelCount).toBe(2);
    expect(summary.ytdFees.satTaxesInBase).toBe(12.5);
    expect(summary.ytdFees.satTaxesCount).toBe(1);

    expect(summary.ytdTotalExpensesInBase).toBe(754.5);
    expect(summary.ytdExpensesByCategory[0]?.slug).toBe("comida");

    const lines = formatFeesAndSpendingContextLines({
      summary,
      baseCur: "GTQ",
      monthlyCashflow: [
        {
          month: "2026-11",
          label: "Nov",
          incomeInBase: 250,
          expenseInBase: 26,
          debtPaymentsInBase: 0,
          netInBase: 224,
        },
        {
          month: "2026-12",
          label: "Dic",
          incomeInBase: 250,
          expenseInBase: 433.5,
          debtPaymentsInBase: 0,
          netInBase: -183.5,
        },
      ],
    });

    expect(lines[0]).toContain("FINANCE_FEES_AND_TAXES");
    expect(lines[0]).toContain("Recurrente_pasarela=Q13.25 (1)");
    expect(lines[0]).toContain("FEL_INFILE=Q0.25 (1)");
    expect(lines[0]).toContain("Impuestos_SAT=Q12.50 (1)");
    expect(lines[1]).toContain("FINANCE_YTD_EXPENSES_BY_CATEGORY");
    expect(lines[2]).toContain("FINANCE_6M_CASHFLOW_HISTORY");
  });
});
