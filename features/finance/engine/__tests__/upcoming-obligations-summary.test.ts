import { describe, expect, it } from "vitest";
import {
  computeUpcomingObligationsWindows,
  formatFinanceAccountContextLine,
  formatUpcomingObligationLine,
  formatUpcomingTotalsBlock,
} from "../upcoming-obligations-summary";
import type {
  FinanceAccountWithCycle,
  FinanceUpcomingObligation,
} from "../../types";

const FX = { USD: 7.75 };
const TODAY = "2026-12-25";

function buildLiveRegressionObligations(): FinanceUpcomingObligation[] {
  return [
    {
      id: "rec-due:antigravity",
      kind: "recurring_due",
      title: "Antigravity",
      subtitle: "Compromiso recurrente",
      dueDate: "2026-12-26",
      daysUntil: 1,
      amount: 100,
      currency: "USD",
      amountInBase: 775,
      isVariable: false,
      amountMode: "fixed",
      urgency: "urgent_48h",
      isPaid: false,
      targetId: "rec-antigravity",
      cycleKey: "2026-12",
    },
    {
      id: "card-due:banrural",
      kind: "card_payment",
      title: "Pago Banrural Sueña Visa",
      subtitle: "Vence día 31 · Corte día 5",
      dueDate: "2026-12-31",
      daysUntil: 6,
      amount: 4703.38,
      currency: "GTQ",
      amountInBase: 6600.5,
      secondaryAmount: 244.79,
      secondaryCurrency: "USD",
      minimumAmount: 645,
      secondaryMinimumAmount: 25,
      isMinimumPaid: false,
      urgency: "safe",
      isPaid: false,
      targetId: "card-banrural",
      cycleKey: "2026-12",
    },
    {
      id: "rec-due:luz",
      kind: "recurring_due",
      title: "Energía eléctrica",
      subtitle: "Variable · Pendiente de monto",
      dueDate: "2027-01-01",
      daysUntil: 7,
      amount: 0,
      currency: "GTQ",
      amountInBase: 0,
      isVariable: true,
      amountMode: "variable",
      urgency: "safe",
      isPaid: false,
      targetId: "rec-luz",
      cycleKey: "2027-01",
    },
    {
      id: "rec-due:agua",
      kind: "recurring_due",
      title: "Agua potable",
      subtitle: "Compromiso recurrente",
      dueDate: "2027-01-01",
      daysUntil: 7,
      amount: 75,
      currency: "GTQ",
      amountInBase: 75,
      isVariable: false,
      amountMode: "fixed",
      urgency: "safe",
      isPaid: false,
      targetId: "rec-agua",
      cycleKey: "2027-01",
    },
    {
      id: "rec-due:supabase",
      kind: "recurring_due",
      title: "Supabase",
      subtitle: "Variable · Pendiente de monto",
      dueDate: "2027-01-03",
      daysUntil: 9,
      amount: 0,
      currency: "USD",
      amountInBase: 0,
      isVariable: true,
      amountMode: "variable",
      urgency: "safe",
      isPaid: false,
      targetId: "rec-supabase",
      cycleKey: "2027-01",
    },
    {
      id: "rec-due:internet",
      kind: "recurring_due",
      title: "Internet",
      subtitle: "Compromiso recurrente",
      dueDate: "2027-01-05",
      daysUntil: 11,
      amount: 180,
      currency: "GTQ",
      amountInBase: 180,
      isVariable: false,
      amountMode: "fixed",
      urgency: "safe",
      isPaid: false,
      targetId: "rec-internet",
      cycleKey: "2027-01",
    },
    {
      id: "rec-due:vercel",
      kind: "recurring_due",
      title: "Vercel",
      subtitle: "Compromiso recurrente",
      dueDate: "2027-01-07",
      daysUntil: 13,
      amount: 30,
      currency: "USD",
      amountInBase: 232.5,
      isVariable: false,
      amountMode: "fixed",
      urgency: "safe",
      isPaid: false,
      targetId: "rec-vercel",
      cycleKey: "2027-01",
    },
    {
      id: "debt-due:vercel-arrears",
      kind: "debt_due",
      title: "Deuda: Vercel",
      subtitle: "Mes atrasado Vercel (7 dic)",
      dueDate: "2027-01-07",
      daysUntil: 13,
      amount: 30,
      currency: "USD",
      amountInBase: 232.5,
      urgency: "safe",
      isPaid: false,
      targetId: "debt-vercel",
      cycleKey: "2027-01-07",
    },
    {
      id: "card-due:bi",
      kind: "card_payment",
      title: "Pago Banco Industrial Visa ••••3383",
      subtitle: "Vence día 19 · Corte día 25",
      dueDate: "2027-01-19",
      daysUntil: 25,
      amount: 1270.94,
      currency: "GTQ",
      amountInBase: 3442.1,
      secondaryAmount: 280.15,
      secondaryCurrency: "USD",
      minimumAmount: 4.83,
      secondaryMinimumAmount: 38.36,
      isMinimumPaid: false,
      urgency: "safe",
      isPaid: false,
      targetId: "card-bi",
      cycleKey: "2027-01",
    },
  ];
}

describe("upcoming-obligations-summary deterministic engine", () => {
  it("computes exact 7d, 14d, and 30d multi-currency totals across Contado, Minimum, and Non-Card scenarios", () => {
    const obligations = buildLiveRegressionObligations();
    const windows = computeUpcomingObligationsWindows({
      obligations,
      today: TODAY,
      baseCurrency: "GTQ",
      fxRates: FX,
    });

    expect(windows).toHaveLength(3);

    // 7d (through 2027-01-01): Antigravity + Banrural + Energía eléctrica (var) + Agua
    const w7 = windows[0]!;
    expect(w7.label).toBe("proximos_7d");
    expect(w7.untilDate).toBe("2027-01-01");
    expect(w7.itemCount).toBe(4);
    expect(w7.hasCreditCard).toBe(true);
    expect(w7.contado.byCurrency).toEqual([
      { currency: "GTQ", nativeTotal: 4778.38, equivalentInBase: 4778.38, fxRateToBase: 1 },
      { currency: "USD", nativeTotal: 344.79, equivalentInBase: 2672.12, fxRateToBase: 7.75 },
    ]);
    expect(w7.contado.totalInBase).toBe(7450.5);
    expect(w7.minimum.byCurrency).toEqual([
      { currency: "GTQ", nativeTotal: 720, equivalentInBase: 720, fxRateToBase: 1 },
      { currency: "USD", nativeTotal: 125, equivalentInBase: 968.75, fxRateToBase: 7.75 },
    ]);
    expect(w7.minimum.totalInBase).toBe(1688.75);
    expect(w7.nonCard.totalInBase).toBe(850);
    expect(w7.pendingVariableItems).toEqual([
      { title: "Energía eléctrica", currency: "GTQ", dueDate: "2027-01-01" },
    ]);

    // 14d (through 2027-01-08): adds Supabase (var) + Internet + Vercel rec + Vercel debt
    const w14 = windows[1]!;
    expect(w14.label).toBe("proximos_14d");
    expect(w14.untilDate).toBe("2027-01-08");
    expect(w14.itemCount).toBe(8);
    expect(w14.contado.byCurrency).toEqual([
      { currency: "GTQ", nativeTotal: 4958.38, equivalentInBase: 4958.38, fxRateToBase: 1 },
      { currency: "USD", nativeTotal: 404.79, equivalentInBase: 3137.12, fxRateToBase: 7.75 },
    ]);
    expect(w14.contado.totalInBase).toBe(8095.5);
    expect(w14.minimum.byCurrency).toEqual([
      { currency: "GTQ", nativeTotal: 900, equivalentInBase: 900, fxRateToBase: 1 },
      { currency: "USD", nativeTotal: 185, equivalentInBase: 1433.75, fxRateToBase: 7.75 },
    ]);
    expect(w14.minimum.totalInBase).toBe(2333.75);
    expect(w14.nonCard.byCurrency).toEqual([
      { currency: "GTQ", nativeTotal: 255, equivalentInBase: 255, fxRateToBase: 1 },
      { currency: "USD", nativeTotal: 160, equivalentInBase: 1240, fxRateToBase: 7.75 },
    ]);
    expect(w14.nonCard.totalInBase).toBe(1495);
    expect(w14.pendingVariableItems).toEqual([
      { title: "Energía eléctrica", currency: "GTQ", dueDate: "2027-01-01" },
      { title: "Supabase", currency: "USD", dueDate: "2027-01-03" },
    ]);

    // 30d (through 2027-01-24): adds BI Visa ••••3383 bimonetary card
    const w30 = windows[2]!;
    expect(w30.label).toBe("proximos_30d");
    expect(w30.untilDate).toBe("2027-01-24");
    expect(w30.itemCount).toBe(9);
    expect(w30.contado.byCurrency).toEqual([
      { currency: "GTQ", nativeTotal: 6229.32, equivalentInBase: 6229.32, fxRateToBase: 1 },
      { currency: "USD", nativeTotal: 684.94, equivalentInBase: 5308.29, fxRateToBase: 7.75 },
    ]);
    expect(w30.contado.totalInBase).toBe(11537.61);
    expect(w30.minimum.byCurrency).toEqual([
      { currency: "GTQ", nativeTotal: 904.83, equivalentInBase: 904.83, fxRateToBase: 1 },
      { currency: "USD", nativeTotal: 223.36, equivalentInBase: 1731.04, fxRateToBase: 7.75 },
    ]);
    expect(w30.minimum.totalInBase).toBe(2635.87);
    expect(w30.nonCard.totalInBase).toBe(1495);

    const block = formatUpcomingTotalsBlock(windows, "GTQ", FX);
    expect(block).toContain("FINANCE_UPCOMING_TOTALS");
    expect(block).toContain("Q4,958.38 + USD: $404.79 (≈ Q3,137.12) => TOTAL: Q8,095.50");
    expect(block).toContain("Q900.00 + USD: $185.00 (≈ Q1,433.75) => TOTAL: Q2,333.75");
    expect(block).toContain("Q255.00 + USD: $160.00 (≈ Q1,240.00) => TOTAL: Q1,495.00");
    expect(block).toContain("variables_sin_monto=[Energía eléctrica (GTQ, 2027-01-01), Supabase (USD, 2027-01-03)]");
  });

  it("handles minimum-already-paid cards, paid items, cutoffs, overdue items, estimated variables, and cards without minimum", () => {
    const obligations: FinanceUpcomingObligation[] = [
      // Paid card -> ignored completely
      {
        id: "card-paid",
        kind: "card_payment",
        title: "Tarjeta Pagada",
        subtitle: "Ciclo pagado",
        dueDate: "2026-12-28",
        daysUntil: 3,
        amount: 2000,
        currency: "GTQ",
        amountInBase: 2000,
        minimumAmount: 200,
        urgency: "safe",
        isPaid: true,
        targetId: "c1",
        cycleKey: "2026-12",
      },
      // Cutoff event -> ignored completely
      {
        id: "card-cutoff",
        kind: "card_cutoff",
        title: "Corte BAC",
        subtitle: "Corte",
        dueDate: "2026-12-27",
        daysUntil: 2,
        amount: 500,
        currency: "GTQ",
        amountInBase: 500,
        urgency: "safe",
        isPaid: false,
        targetId: "c2",
        cycleKey: "2026-12",
      },
      // Card with minimum already paid -> included in contado, 0 in minimum
      {
        id: "card-min-paid",
        kind: "card_payment",
        title: "Pago BAC Visa",
        subtitle: "Mínimo cubierto",
        dueDate: "2026-12-29",
        daysUntil: 4,
        amount: 1000,
        currency: "GTQ",
        amountInBase: 1000,
        minimumAmount: 150,
        isMinimumPaid: true,
        urgency: "upcoming_5d",
        isPaid: false,
        targetId: "c3",
        cycleKey: "2026-12",
      },
      // Card without configured minimum -> falls back to contado conservatively + flagged
      {
        id: "card-no-min",
        kind: "card_payment",
        title: "Pago Promerica",
        subtitle: "Vence día 30",
        dueDate: "2026-12-30",
        daysUntil: 5,
        amount: 500,
        currency: "GTQ",
        amountInBase: 500,
        minimumAmount: null,
        secondaryMinimumAmount: null,
        isMinimumPaid: false,
        urgency: "upcoming_5d",
        isPaid: false,
        targetId: "c4",
        cycleKey: "2026-12",
      },
      // Overdue recurring item (daysUntil < 0) -> included in 7d window
      {
        id: "rec-overdue",
        kind: "recurring_due",
        title: "Dominio",
        subtitle: "Compromiso recurrente",
        dueDate: "2026-12-23",
        daysUntil: -2,
        amount: 20,
        currency: "USD",
        amountInBase: 155,
        isVariable: false,
        amountMode: "fixed",
        urgency: "due_today",
        isPaid: false,
        targetId: "r1",
        cycleKey: "2026-12",
      },
      // Variable recurring bill WITH estimated amount -> included in totals AND listed in estimatedVariableItems
      {
        id: "rec-var-est",
        kind: "recurring_due",
        title: "Energía eléctrica",
        subtitle: "Variable · Últ. Q420.00",
        dueDate: "2026-12-31",
        daysUntil: 6,
        amount: 420,
        currency: "GTQ",
        amountInBase: 420,
        isVariable: true,
        amountMode: "variable",
        lastPaidAmount: 420,
        urgency: "safe",
        isPaid: false,
        targetId: "r2",
        cycleKey: "2026-12",
      },
    ];

    const [w7] = computeUpcomingObligationsWindows({
      obligations,
      today: TODAY,
      baseCurrency: "GTQ",
      fxRates: FX,
      horizons: [7],
    });

    expect(w7!.itemCount).toBe(4);
    // Contado: BAC 1000 + Promerica 500 + Luz est 420 = Q1,920 + Dominio $20 (Q155) = Q2,075
    expect(w7!.contado.totalInBase).toBe(2075);
    // Minimum: BAC 0 (min paid) + Promerica 500 (fallback) + Luz 420 = Q920 + Dominio $20 (Q155) = Q1,075
    expect(w7!.minimum.totalInBase).toBe(1075);
    expect(w7!.cardsMissingMinimum).toEqual(["Pago Promerica"]);
    expect(w7!.pendingVariableItems).toEqual([]);
    expect(w7!.estimatedVariableItems).toEqual([
      { title: "Energía eléctrica", amount: 420, currency: "GTQ", dueDate: "2026-12-31" },
    ]);

    const block = formatUpcomingTotalsBlock([w7!], "GTQ", FX);
    expect(block).toContain("variables_estimadas_incluidas=[Energía eléctrica ~Q420.00]");
    expect(block).toContain("tarjetas_sin_minimo_registrado=[Pago Promerica]");

    const minPaidLine = formatUpcomingObligationLine(obligations[2]!, "GTQ", FX);
    expect(minPaidLine).toContain("MÍNIMO: YA PAGADO");

    const overdueLine = formatUpcomingObligationLine(obligations[4]!, "GTQ", FX);
    expect(overdueLine).toContain("vencido hace 2d");
    expect(overdueLine).toContain("$20.00 (≈ Q155.00)");
  });

  it("omits redundant card scenarios when a window has no credit cards", () => {
    const obligations: FinanceUpcomingObligation[] = [
      {
        id: "rec-agua",
        kind: "recurring_due",
        title: "Agua potable",
        subtitle: "Compromiso recurrente",
        dueDate: "2026-12-28",
        daysUntil: 3,
        amount: 75,
        currency: "GTQ",
        amountInBase: 75,
        isVariable: false,
        amountMode: "fixed",
        urgency: "upcoming_5d",
        isPaid: false,
        targetId: "r-agua",
        cycleKey: "2026-12",
      },
    ];
    const windows = computeUpcomingObligationsWindows({
      obligations,
      today: TODAY,
      baseCurrency: "GTQ",
      fxRates: FX,
      horizons: [7],
    });
    const block = formatUpcomingTotalsBlock(windows, "GTQ", FX);
    expect(block).toContain("TOTAL=[GTQ: Q75.00 => TOTAL: Q75.00]");
    expect(block).not.toContain("SOLO_MINIMO_TARJETAS");
    expect(block).not.toContain("SIN_TARJETAS");
  });

  it("formats bimonetary obligation and account context lines with additive + syntax and combined totals", () => {
    const obligations = buildLiveRegressionObligations();
    const banruralLine = formatUpcomingObligationLine(obligations[1]!, "GTQ", FX);
    expect(banruralLine).toBe(
      "- 2026-12-31 (en 6d) [TARJETA]: Pago Banrural Sueña Visa · CONTADO: Q4,703.38 + $244.79 (= Q6,600.50 total) | MÍNIMO: Q645.00 + $25.00 (= Q838.75 total)"
    );

    const variableLine = formatUpcomingObligationLine(obligations[2]!, "GTQ", FX);
    expect(variableLine).toBe(
      "- 2027-01-01 (en 7d) [VARIABLE]: Energía eléctrica · Variable (GTQ, monto pendiente)"
    );

    const vercelDebtLine = formatUpcomingObligationLine(obligations[7]!, "GTQ", FX);
    expect(vercelDebtLine).toBe(
      "- 2027-01-07 (en 13d) [DEUDA]: Deuda: Vercel (Mes atrasado Vercel (7 dic)) · $30.00 (≈ Q232.50)"
    );

    const banruralAccount: FinanceAccountWithCycle = {
      id: "284cbc3b-360f-448e-b68f-0a1f08f513d1",
      user_id: "u1",
      name: "Banrural Sueña Visa",
      account_type: "credit_card",
      institution: "Banrural",
      last4: "",
      currency: "GTQ",
      current_balance: 4703.38,
      available_credit: -261.7,
      secondary_currency: "USD",
      secondary_balance: 244.79,
      secondary_available_credit: -32.71,
      secondary_statement_balance: 244.79,
      secondary_minimum_payment: 25,
      credit_limit: 6400,
      statement_balance: 4703.38,
      minimum_payment: 645,
      cut_off_day: 5,
      payment_due_day: 31,
      reminder_days_before: [5, 2, 0],
      cut_off_reminder_enabled: true,
      last_paid_cycle_key: "",
      last_paid_min_cycle_key: "",
      last_statement_captured_at: null,
      notes: "",
      is_default: false,
      is_active: true,
      created_at: "",
      updated_at: "",
      balanceInBase: 6600.5,
      cycle: {
        nextCutOffDate: "2027-01-05",
        lastCutOffDate: "2026-12-05",
        nextDueDate: "2026-12-31",
        daysUntilCutOff: 11,
        daysUntilDue: 6,
        cycleKey: "2026-12",
        isPaidThisCycle: false,
        isMinimumPaidThisCycle: false,
        needsFreshStatementCapture: false,
        amountDueEstimate: 4703.38,
        minimumDueEstimate: 645,
        secondaryAmountDueEstimate: 244.79,
        secondaryMinimumDueEstimate: 25,
        utilizationPct: 104.1,
        urgency: "safe",
        daysOfFinancingIfBuyToday: 37,
      },
    };

    const accLine = formatFinanceAccountContextLine(banruralAccount, "GTQ", FX, {
      monthExpensesPrimary: 180,
      monthExpensesSecondary: 12.5,
    });
    expect(accLine).toContain("deuda=Q4,703.38 + $244.79 (= Q6,600.50 total)");
    expect(accLine).toContain("contado=Q4,703.38 + $244.79 (= Q6,600.50 total)");
    expect(accLine).toContain("min=Q645.00 + $25.00 (= Q838.75 total)");
    expect(accLine).toContain("gastos_mes=Q180.00 + $12.50");
    expect(accLine).toContain("(SOBREGIRADA)");
  });
});
