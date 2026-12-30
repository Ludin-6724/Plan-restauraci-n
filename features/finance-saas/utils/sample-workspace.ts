import {
  DEFAULT_FINANCE_CATEGORIES,
  type FinanceAccountWithCycle,
  type FinanceCategoryAggregate,
  type FinanceCategoryRow,
  type FinanceDebtWithMetrics,
  type FinanceInvestmentWithMetrics,
  type FinanceMonthlyCashflowPoint,
  type FinanceOverviewPayload,
  type FinanceReceivableWithMetrics,
  type FinanceRecurringWithMetrics,
  type FinanceTransaction,
  type FinanceUpcomingObligation,
} from "@/features/finance/types";

const SAMPLE_USER_ID = "sample-preview-user";

let samplePreviewActive = false;
const samplePreviewListeners = new Set<() => void>();

function emitSamplePreviewChange() {
  samplePreviewListeners.forEach((cb) => cb());
}

export function subscribeSamplePreview(cb: () => void): () => void {
  samplePreviewListeners.add(cb);
  return () => {
    samplePreviewListeners.delete(cb);
  };
}

export function getSamplePreviewActive(): boolean {
  return samplePreviewActive;
}

export function getSamplePreviewServer(): boolean {
  return false;
}

export function enableSamplePreview(): void {
  if (samplePreviewActive) return;
  samplePreviewActive = true;
  emitSamplePreviewChange();
}

export function disableSamplePreview(): void {
  if (!samplePreviewActive) return;
  samplePreviewActive = false;
  emitSamplePreviewChange();
}

let cachedSampleKey: string | null = null;
let cachedSampleValue: FinanceOverviewPayload | null = null;

/** Referentially stable cached sample overview by `(currency, todayIso)`. */
export function getCachedSampleFinanceOverview(
  rawCurrency: string = "GTQ",
  todayIso: string = "2026-12-15"
): FinanceOverviewPayload {
  const key = `${rawCurrency.trim().toUpperCase() === "USD" ? "USD" : "GTQ"}|${todayIso}`;
  if (cachedSampleKey === key && cachedSampleValue) {
    return cachedSampleValue;
  }
  const built = buildSampleFinanceOverview(rawCurrency, todayIso);
  cachedSampleKey = key;
  cachedSampleValue = built;
  return built;
}

function parseIsoDate(iso: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return new Date(2026, 11, 15);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function formatIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shiftIsoDays(iso: string, deltaDays: number): string {
  const d = parseIsoDate(iso);
  d.setDate(d.getDate() + deltaDays);
  return formatIsoDate(d);
}

function sameMonthDate(iso: string, targetDay: number): string {
  const d = parseIsoDate(iso);
  const maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const safeDay = Math.max(1, Math.min(maxDay, targetDay));
  return formatIsoDate(new Date(d.getFullYear(), d.getMonth(), safeDay));
}

function buildRecentSixMonths(todayIso: string, scale: number): FinanceMonthlyCashflowPoint[] {
  const SHORT_MONTHS = [
    "Ene",
    "Feb",
    "Mar",
    "Abr",
    "May",
    "Jun",
    "Jul",
    "Ago",
    "Sep",
    "Oct",
    "Nov",
    "Dic",
  ];
  const base = parseIsoDate(todayIso);
  const templates = [
    { inc: 13200, exp: 9100, debt: 900 },
    { inc: 13800, exp: 9450, debt: 950 },
    { inc: 13500, exp: 8700, debt: 850 },
    { inc: 14100, exp: 9300, debt: 900 },
    { inc: 14400, exp: 8950, debt: 950 },
    { inc: 14400, exp: 4225, debt: 600 },
  ];

  return templates.map((tpl, idx) => {
    const offset = idx - (templates.length - 1);
    const dt = new Date(base.getFullYear(), base.getMonth() + offset, 1);
    const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
    const inc = Math.round(tpl.inc * scale * 100) / 100;
    const exp = Math.round(tpl.exp * scale * 100) / 100;
    const debt = Math.round(tpl.debt * scale * 100) / 100;
    return {
      month: ym,
      label: SHORT_MONTHS[dt.getMonth()] ?? ym.slice(5),
      incomeInBase: inc,
      expenseInBase: exp,
      debtPaymentsInBase: debt,
      netInBase: Math.round((inc - exp - debt) * 100) / 100,
    };
  });
}

/**
 * Pure, deterministic client-side sample workspace (`FinanceOverviewPayload`).
 * Zero network calls and zero Postgres writes — used automatically during the
 * Day-0 live tour or when a new user taps "Ver ejemplo interactivo".
 */
export function buildSampleFinanceOverview(
  rawCurrency: string = "GTQ",
  todayIso: string = "2026-12-15"
): FinanceOverviewPayload {
  const baseCur = rawCurrency.trim().toUpperCase() === "USD" ? "USD" : "GTQ";
  const fxUsdToGtq = 7.75;
  const scale = baseCur === "USD" ? 1 / fxUsdToGtq : 1;
  const s = (gtqAmount: number) => Math.round(gtqAmount * scale * 100) / 100;

  const month = todayIso.slice(0, 7);
  const nowIso = `${todayIso}T12:00:00.000Z`;
  const cardDueDate = shiftIsoDays(todayIso, 5);
  const cardCutOffDate = shiftIsoDays(todayIso, 18);
  const overdueBillDate = shiftIsoDays(todayIso, -2);
  const upcomingRentDate = shiftIsoDays(todayIso, 3);
  const upcomingPowerDate = shiftIsoDays(todayIso, 7);
  const paidPhoneDate = sameMonthDate(todayIso, Math.max(1, parseIsoDate(todayIso).getDate() - 3));
  const nextMonthPhoneDate = shiftIsoDays(todayIso, 27);
  const debtDueDate = shiftIsoDays(todayIso, 9);
  const receivableDate = shiftIsoDays(todayIso, 4);

  const biBalance = s(6850);
  const cashBalance = s(1600);
  const liquidTotal = Math.round((biBalance + cashBalance) * 100) / 100;

  const cardPrimaryBalance = s(1450);
  const cardSecondaryUsd = baseCur === "GTQ" ? 42 : 0;
  const cardTotalInBase =
    baseCur === "GTQ"
      ? Math.round((cardPrimaryBalance + cardSecondaryUsd * fxUsdToGtq) * 100) / 100
      : cardPrimaryBalance;
  const cardMinPrimary = s(210);
  const cardMinSecondaryUsd = baseCur === "GTQ" ? 12 : 0;
  const cardMinInBase =
    baseCur === "GTQ"
      ? Math.round((cardMinPrimary + cardMinSecondaryUsd * fxUsdToGtq) * 100) / 100
      : cardMinPrimary;

  const accounts: FinanceAccountWithCycle[] = [
    {
      id: "sample-acc-bi",
      user_id: SAMPLE_USER_ID,
      name: "BI Monetaria",
      account_type: "checking",
      institution: "Banco Industrial",
      last4: "9041",
      currency: baseCur,
      current_balance: biBalance,
      credit_limit: null,
      statement_balance: null,
      minimum_payment: null,
      cut_off_day: null,
      payment_due_day: null,
      reminder_days_before: [],
      cut_off_reminder_enabled: false,
      last_paid_cycle_key: "",
      notes: "Cuenta de ejemplo",
      is_default: true,
      is_favorite: true,
      sort_order: 0,
      color_key: "teal",
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      cycle: null,
      balanceInBase: biBalance,
    },
    {
      id: "sample-acc-cash",
      user_id: SAMPLE_USER_ID,
      name: "Efectivo diario",
      account_type: "cash",
      institution: "Billetera",
      last4: "",
      currency: baseCur,
      current_balance: cashBalance,
      credit_limit: null,
      statement_balance: null,
      minimum_payment: null,
      cut_off_day: null,
      payment_due_day: null,
      reminder_days_before: [],
      cut_off_reminder_enabled: false,
      last_paid_cycle_key: "",
      notes: "Efectivo de ejemplo",
      is_default: false,
      is_favorite: true,
      sort_order: 1,
      color_key: "amber",
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      cycle: null,
      balanceInBase: cashBalance,
    },
    {
      id: "sample-acc-bac",
      user_id: SAMPLE_USER_ID,
      name: "BAC Clásica",
      account_type: "credit_card",
      institution: "BAC Credomatic",
      last4: "4821",
      currency: baseCur,
      current_balance: cardPrimaryBalance,
      available_credit: s(10550),
      secondary_currency: baseCur === "GTQ" ? "USD" : null,
      secondary_balance: cardSecondaryUsd,
      secondary_available_credit: baseCur === "GTQ" ? 1458 : null,
      secondary_statement_balance: cardSecondaryUsd || null,
      secondary_minimum_payment: cardMinSecondaryUsd || null,
      credit_limit: s(12000),
      statement_balance: cardPrimaryBalance,
      minimum_payment: cardMinPrimary,
      monthly_interest_rate_pct: 3.6,
      cut_off_day: 25,
      payment_due_day: 12,
      reminder_days_before: [5, 2, 0],
      cut_off_reminder_enabled: true,
      last_paid_cycle_key: "",
      last_paid_min_cycle_key: "",
      last_statement_captured_at: nowIso,
      notes: "Tarjeta bimoneda de ejemplo",
      is_default: false,
      is_favorite: true,
      sort_order: 2,
      color_key: "indigo",
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      balanceInBase: cardTotalInBase,
      cycle: {
        nextCutOffDate: cardCutOffDate,
        lastCutOffDate: shiftIsoDays(todayIso, -12),
        nextDueDate: cardDueDate,
        daysUntilCutOff: 18,
        daysUntilDue: 5,
        cycleKey: `${month}-12`,
        isPaidThisCycle: false,
        isMinimumPaidThisCycle: false,
        needsFreshStatementCapture: false,
        amountDueEstimate: cardPrimaryBalance,
        minimumDueEstimate: cardMinPrimary,
        secondaryAmountDueEstimate: cardSecondaryUsd,
        secondaryMinimumDueEstimate: cardMinSecondaryUsd,
        utilizationPct: 14.8,
        urgency: "upcoming_5d",
        daysOfFinancingIfBuyToday: 38,
      },
    },
  ];

  const categories: FinanceCategoryRow[] = DEFAULT_FINANCE_CATEGORIES.map((c, idx) => ({
    id: `sample-cat-${idx}`,
    user_id: SAMPLE_USER_ID,
    slug: c.slug,
    name: c.name,
    kind: c.kind,
    monthly_budget:
      c.slug === "comida"
        ? s(1500)
        : c.slug === "supermercado"
          ? s(2200)
          : c.slug === "transporte"
            ? s(1000)
            : null,
    is_archived: false,
  }));

  const internetAmt = s(295);
  const rentAmt = s(3000);
  const powerAmt = s(380);
  const phoneAmt = s(185);

  const recurring: FinanceRecurringWithMetrics[] = [
    {
      id: "sample-rec-internet",
      user_id: SAMPLE_USER_ID,
      account_id: "sample-acc-bi",
      kind: "bill",
      name: "Internet fibra óptica",
      amount: internetAmt,
      amount_mode: "fixed",
      last_paid_amount: internetAmt,
      currency: baseCur,
      category_slug: "vivienda",
      frequency: "monthly",
      billing_day: parseIsoDate(overdueBillDate).getDate(),
      next_due_date: overdueBillDate,
      reminder_days_before: [3, 1, 0],
      auto_log: false,
      total_installments: null,
      paid_installments: 0,
      last_paid_date: null,
      notes: "Pago fijo de ejemplo vencido",
      status: "active",
      created_at: nowIso,
      updated_at: nowIso,
      isVariable: false,
      effectiveAmount: internetAmt,
      isEstimated: false,
      daysUntilDue: -2,
      monthlyNormalizedInBase: internetAmt,
      amountInBase: internetAmt,
      accountLabel: "BI Monetaria ••••9041",
      recentPayments: [],
    },
    {
      id: "sample-rec-rent",
      user_id: SAMPLE_USER_ID,
      account_id: "sample-acc-bi",
      kind: "bill",
      name: "Alquiler apartamento",
      amount: rentAmt,
      amount_mode: "fixed",
      last_paid_amount: rentAmt,
      currency: baseCur,
      category_slug: "vivienda",
      frequency: "monthly",
      billing_day: parseIsoDate(upcomingRentDate).getDate(),
      next_due_date: upcomingRentDate,
      reminder_days_before: [5, 2, 0],
      auto_log: false,
      total_installments: null,
      paid_installments: 0,
      last_paid_date: null,
      notes: "Pago fijo próximo de ejemplo",
      status: "active",
      created_at: nowIso,
      updated_at: nowIso,
      isVariable: false,
      effectiveAmount: rentAmt,
      isEstimated: false,
      daysUntilDue: 3,
      monthlyNormalizedInBase: rentAmt,
      amountInBase: rentAmt,
      accountLabel: "BI Monetaria ••••9041",
      recentPayments: [],
    },
    {
      id: "sample-rec-power",
      user_id: SAMPLE_USER_ID,
      account_id: "sample-acc-bi",
      kind: "bill",
      name: "Energía eléctrica",
      amount: null,
      amount_mode: "variable",
      last_paid_amount: powerAmt,
      currency: baseCur,
      category_slug: "vivienda",
      frequency: "monthly",
      billing_day: parseIsoDate(upcomingPowerDate).getDate(),
      next_due_date: upcomingPowerDate,
      reminder_days_before: [3, 1],
      auto_log: false,
      total_installments: null,
      paid_installments: 0,
      last_paid_date: null,
      notes: "Monto estimado según recibo anterior",
      status: "active",
      created_at: nowIso,
      updated_at: nowIso,
      isVariable: true,
      effectiveAmount: powerAmt,
      isEstimated: true,
      daysUntilDue: 7,
      monthlyNormalizedInBase: powerAmt,
      amountInBase: powerAmt,
      accountLabel: "BI Monetaria ••••9041",
      recentPayments: [],
    },
    {
      id: "sample-rec-phone",
      user_id: SAMPLE_USER_ID,
      account_id: "sample-acc-bac",
      kind: "subscription",
      name: "Plan celular",
      amount: phoneAmt,
      amount_mode: "fixed",
      last_paid_amount: phoneAmt,
      currency: baseCur,
      category_slug: "suscripciones",
      frequency: "monthly",
      billing_day: parseIsoDate(paidPhoneDate).getDate(),
      next_due_date: nextMonthPhoneDate,
      reminder_days_before: [2, 0],
      auto_log: false,
      total_installments: null,
      paid_installments: 0,
      last_paid_date: paidPhoneDate,
      notes: "Pagado este mes",
      status: "active",
      created_at: nowIso,
      updated_at: nowIso,
      isVariable: false,
      effectiveAmount: phoneAmt,
      isEstimated: false,
      daysUntilDue: 27,
      monthlyNormalizedInBase: phoneAmt,
      amountInBase: phoneAmt,
      accountLabel: "BAC Clásica ••••4821",
      recentPayments: [
        {
          id: "sample-tx-phone",
          tx_date: paidPhoneDate,
          amount: phoneAmt,
          currency: baseCur,
          amount_in_base: phoneAmt,
          account_id: "sample-acc-bac",
          account_label: "BAC Clásica ••••4821",
          description: "Pago mensual plan celular",
        },
      ],
    },
  ];

  const debtRemaining = s(2400);
  const debtOriginal = s(6000);
  const debtMonthly = s(600);
  const debts: FinanceDebtWithMetrics[] = [
    {
      id: "sample-debt-1",
      user_id: SAMPLE_USER_ID,
      creditor: "Banrural",
      title: "Préstamo equipo de trabajo",
      category: "loan",
      currency: baseCur,
      original_amount: debtOriginal,
      remaining_balance: debtRemaining,
      due_date: debtDueDate,
      monthly_payment: debtMonthly,
      reminder_days_before: [3, 1],
      status: "active",
      notes: "Deuda de ejemplo",
      paid_at: null,
      created_at: nowIso,
      updated_at: nowIso,
      remainingInBase: debtRemaining,
      originalInBase: debtOriginal,
      paidAmount: Math.round((debtOriginal - debtRemaining) * 100) / 100,
      progressPct: 60,
      daysUntilDue: 9,
    },
  ];

  const recAmt = s(1200);
  const receivables: FinanceReceivableWithMetrics[] = [
    {
      id: "sample-receivable-1",
      user_id: SAMPLE_USER_ID,
      client_name: "Estudio Norte",
      project_title: "Consultoría mensual",
      category: "retainer",
      currency: baseCur,
      original_amount: recAmt,
      received_amount: 0,
      remaining_amount: recAmt,
      expected_date: receivableDate,
      status: "pending",
      reminder_days_before: [2, 0],
      notes: "Cobro esperado de ejemplo",
      collected_at: null,
      created_at: nowIso,
      updated_at: nowIso,
      remainingInBase: recAmt,
      originalInBase: recAmt,
      receivedInBase: 0,
      progressPct: 0,
      daysUntilExpected: 4,
    },
  ];

  const invCost = s(5000);
  const invVal = s(5260);
  const invGain = Math.round((invVal - invCost) * 100) / 100;
  const investments: FinanceInvestmentWithMetrics[] = [
    {
      id: "sample-inv-1",
      user_id: SAMPLE_USER_ID,
      account_id: "sample-acc-bi",
      name: "Fondo a plazo fijo",
      ticker: "PLAZO",
      asset_type: "fixed_income",
      platform: "Banco Industrial",
      currency: baseCur,
      quantity: 1,
      avg_cost_unit: invCost,
      invested_capital: invCost,
      current_value: invVal,
      realized_gains: 0,
      dividends_received: invGain,
      operating_expenses: 0,
      expected_monthly_yield: s(45),
      yield_payout_day: 28,
      target_allocation_pct: 100,
      last_valued_at: todayIso,
      notes: "Inversión de ejemplo",
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
      isProductive: false,
      unrealizedGain: invGain,
      operatingCashflowNet: invGain,
      totalReturn: invGain,
      roiPct: 5.2,
      paybackPct: null,
      investedCapitalInBase: invCost,
      currentValueInBase: invVal,
      operatingExpensesInBase: 0,
      operatingCashflowNetInBase: invGain,
      totalReturnInBase: invGain,
      monthGrossYield: s(45),
      monthExpensesAndLosses: 0,
      monthNetCashflow: s(45),
      monthPaidToAccounts: s(45),
      monthGrossYieldInBase: s(45),
      monthNetCashflowInBase: s(45),
      monthPaidToAccountsInBase: s(45),
      avgMonthlyNet: s(43),
      avgMonthlyNetInBase: s(43),
      activeMonthsCount: 6,
      expectedMonthlyYieldInBase: s(45),
      remainingToPayback: 0,
      remainingToPaybackInBase: 0,
      estimatedPaybackMonths: null,
      monthlyYieldOnCostPct: 0.9,
      monthlyHistory: [],
    },
  ];

  const txIncome = s(7200);
  const txSuper = s(1280);
  const txFood = s(640);
  const txGas = s(420);
  const txTodayLunch = s(75);

  const transactions: FinanceTransaction[] = [
    {
      id: "sample-tx-today-lunch",
      user_id: SAMPLE_USER_ID,
      tx_type: "expense",
      amount: txTodayLunch,
      currency: baseCur,
      fx_rate_to_base: 1,
      amount_in_base: txTodayLunch,
      tx_date: todayIso,
      account_id: "sample-acc-cash",
      counterparty_account_id: null,
      investment_id: null,
      recurring_item_id: null,
      debt_id: null,
      category_slug: "comida",
      merchant: "Almuerzo ejecutivo",
      description: "Almuerzo registrado por nota de voz",
      tags: ["ejemplo"],
      source: "AGENT",
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "sample-tx-phone",
      user_id: SAMPLE_USER_ID,
      tx_type: "expense",
      amount: phoneAmt,
      currency: baseCur,
      fx_rate_to_base: 1,
      amount_in_base: phoneAmt,
      tx_date: paidPhoneDate,
      account_id: "sample-acc-bac",
      counterparty_account_id: null,
      investment_id: null,
      recurring_item_id: "sample-rec-phone",
      debt_id: null,
      category_slug: "suscripciones",
      merchant: "Plan celular",
      description: "Pago mensual plan celular",
      tags: ["ejemplo"],
      source: "RECURRING",
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "sample-tx-super",
      user_id: SAMPLE_USER_ID,
      tx_type: "expense",
      amount: txSuper,
      currency: baseCur,
      fx_rate_to_base: 1,
      amount_in_base: txSuper,
      tx_date: sameMonthDate(todayIso, Math.max(1, parseIsoDate(todayIso).getDate() - 4)),
      account_id: "sample-acc-bac",
      counterparty_account_id: null,
      investment_id: null,
      recurring_item_id: null,
      debt_id: null,
      category_slug: "supermercado",
      merchant: "Supermercado semanal",
      description: "Despensa semanal (foto de ticket)",
      tags: ["ejemplo"],
      source: "AGENT_OCR",
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "sample-tx-food",
      user_id: SAMPLE_USER_ID,
      tx_type: "expense",
      amount: txFood,
      currency: baseCur,
      fx_rate_to_base: 1,
      amount_in_base: txFood,
      tx_date: sameMonthDate(todayIso, Math.max(1, parseIsoDate(todayIso).getDate() - 6)),
      account_id: "sample-acc-cash",
      counterparty_account_id: null,
      investment_id: null,
      recurring_item_id: null,
      debt_id: null,
      category_slug: "comida",
      merchant: "Restaurantes y cafés",
      description: "Comidas de la semana",
      tags: ["ejemplo"],
      source: "MANUAL",
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "sample-tx-gas",
      user_id: SAMPLE_USER_ID,
      tx_type: "expense",
      amount: txGas,
      currency: baseCur,
      fx_rate_to_base: 1,
      amount_in_base: txGas,
      tx_date: sameMonthDate(todayIso, Math.max(1, parseIsoDate(todayIso).getDate() - 8)),
      account_id: "sample-acc-bac",
      counterparty_account_id: null,
      investment_id: null,
      recurring_item_id: null,
      debt_id: null,
      category_slug: "transporte",
      merchant: "Gasolinera",
      description: "Combustible semanal",
      tags: ["ejemplo"],
      source: "MANUAL",
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: "sample-tx-income",
      user_id: SAMPLE_USER_ID,
      tx_type: "income",
      amount: txIncome,
      currency: baseCur,
      fx_rate_to_base: 1,
      amount_in_base: txIncome,
      tx_date: sameMonthDate(todayIso, 1),
      account_id: "sample-acc-bi",
      counterparty_account_id: null,
      investment_id: null,
      recurring_item_id: null,
      debt_id: null,
      category_slug: "salario",
      merchant: "Ingreso quincenal",
      description: "Depósito en cuenta monetaria",
      tags: ["ejemplo"],
      source: "MANUAL",
      created_at: nowIso,
      updated_at: nowIso,
    },
  ];

  const monthExpenseInBase =
    Math.round((txTodayLunch + phoneAmt + txSuper + txFood + txGas) * 100) / 100;
  const upcomingUnpaid30dInBase =
    Math.round((cardTotalInBase + internetAmt + rentAmt) * 100) / 100;
  const projectedFreeLiquidityInBase =
    Math.round((liquidTotal - upcomingUnpaid30dInBase) * 100) / 100;
  const totalDebtInBase = Math.round((cardTotalInBase + debtRemaining) * 100) / 100;
  const netWorthInBase =
    Math.round((liquidTotal + invVal - totalDebtInBase) * 100) / 100;

  const upcomingObligations: FinanceUpcomingObligation[] = [
    {
      id: "sample-ob-internet",
      kind: "recurring_due",
      title: "Internet fibra óptica",
      subtitle: "Pago fijo vencido hace 2 días",
      dueDate: overdueBillDate,
      daysUntil: -2,
      amount: internetAmt,
      currency: baseCur,
      amountInBase: internetAmt,
      isVariable: false,
      amountMode: "fixed",
      urgency: "due_today",
      isPaid: false,
      targetId: "sample-rec-internet",
      cycleKey: month,
    },
    {
      id: "sample-ob-rent",
      kind: "recurring_due",
      title: "Alquiler apartamento",
      subtitle: "Pago fijo mensual",
      dueDate: upcomingRentDate,
      daysUntil: 3,
      amount: rentAmt,
      currency: baseCur,
      amountInBase: rentAmt,
      isVariable: false,
      amountMode: "fixed",
      urgency: "upcoming_5d",
      isPaid: false,
      targetId: "sample-rec-rent",
      cycleKey: month,
    },
    {
      id: "sample-ob-bac",
      kind: "card_payment",
      title: "BAC Clásica ••••4821",
      subtitle: "Pago de contado antes de la fecha límite",
      dueDate: cardDueDate,
      daysUntil: 5,
      amount: cardPrimaryBalance,
      currency: baseCur,
      amountInBase: cardTotalInBase,
      secondaryAmount: cardSecondaryUsd || null,
      secondaryCurrency: baseCur === "GTQ" ? "USD" : null,
      minimumAmount: cardMinPrimary,
      secondaryMinimumAmount: cardMinSecondaryUsd || null,
      isMinimumPaid: false,
      needsFreshCapture: false,
      urgency: "upcoming_5d",
      isPaid: false,
      targetId: "sample-acc-bac",
      cycleKey: `${month}-12`,
    },
  ];

  const expensesByCategory: FinanceCategoryAggregate[] = [
    {
      slug: "supermercado",
      name: "Supermercado",
      kind: "expense",
      totalInBase: txSuper,
      txCount: 1,
      sharePct: Math.round((txSuper / monthExpenseInBase) * 100),
      monthlyBudget: s(2200),
    },
    {
      slug: "comida",
      name: "Comida y restaurantes",
      kind: "expense",
      totalInBase: Math.round((txFood + txTodayLunch) * 100) / 100,
      txCount: 2,
      sharePct: Math.round(((txFood + txTodayLunch) / monthExpenseInBase) * 100),
      monthlyBudget: s(1500),
    },
    {
      slug: "transporte",
      name: "Transporte y gasolina",
      kind: "expense",
      totalInBase: txGas,
      txCount: 1,
      sharePct: Math.round((txGas / monthExpenseInBase) * 100),
      monthlyBudget: s(1000),
    },
    {
      slug: "suscripciones",
      name: "Suscripciones y software",
      kind: "expense",
      totalInBase: phoneAmt,
      txCount: 1,
      sharePct: Math.round((phoneAmt / monthExpenseInBase) * 100),
      monthlyBudget: null,
    },
  ];

  const incomeByCategory: FinanceCategoryAggregate[] = [
    {
      slug: "salario",
      name: "Salario / Ingreso principal",
      kind: "income",
      totalInBase: txIncome,
      txCount: 1,
      sharePct: 100,
      monthlyBudget: null,
    },
  ];

  return {
    month,
    today: todayIso,
    preferences: {
      user_id: SAMPLE_USER_ID,
      base_currency: baseCur,
      fx_rates: { USD: fxUsdToGtq },
      default_expense_account_id: "sample-acc-bi",
      reminder_hour_local: "08:00",
      default_card_reminder_days: [5, 2, 0],
      default_sub_reminder_days: [3, 1],
      sync_due_dates_to_calendar: true,
      weekly_digest_enabled: true,
      weekly_digest_day: 0,
      monthly_essential_expenses: s(5200),
      emergency_fund_months: 3,
      giving_pct: 10,
      stewardship_enabled: true,
    },
    accounts,
    categories,
    transactions,
    recurring,
    investments,
    debts,
    receivables,
    savingsGoals: [],
    previousMonthExpenseByCategory: {
      comida: s(890),
      supermercado: s(1150),
      transporte: s(480),
    },
    tradingBridge: {
      openTradesCount: 0,
      openPremiumUsd: 0,
      openPremiumInBase: 0,
      monthRealizedPnlUsd: 0,
      monthRealizedPnlInBase: 0,
      allTimeRealizedPnlUsd: 0,
      allTimeRealizedPnlInBase: 0,
    },
    upcomingObligations,
    monthlyTrend: buildRecentSixMonths(todayIso, scale),
    bestCardToday: {
      accountId: "sample-acc-bac",
      name: "BAC Clásica",
      last4: "4821",
      daysOfFinancing: 38,
      nextCutOffDate: cardCutOffDate,
    },
    summary: {
      monthIncomeInBase: txIncome,
      monthExpenseInBase,
      monthInvestmentYieldInBase: s(45),
      monthNetCashflowInBase: Math.round((txIncome - monthExpenseInBase) * 100) / 100,
      monthDebtPaymentsInBase: 0,
      monthRealCashflowInBase: Math.round((txIncome - monthExpenseInBase) * 100) / 100,
      liquidAssetsInBase: liquidTotal,
      totalCardDebtInBase: cardTotalInBase,
      totalLoanDebtInBase: 0,
      totalGeneralDebtInBase: debtRemaining,
      totalDebtInBase,
      totalReceivablesInBase: recAmt,
      receivables30dInBase: recAmt,
      totalCardContadoInBase: cardTotalInBase,
      totalCardMinimumInBase: cardMinInBase,
      debtByCurrency:
        baseCur === "GTQ"
          ? [
              {
                currency: "GTQ",
                nativeTotal: Math.round((cardPrimaryBalance + debtRemaining) * 100) / 100,
                equivalentInBase: Math.round((cardPrimaryBalance + debtRemaining) * 100) / 100,
                fxRateToBase: 1,
              },
              {
                currency: "USD",
                nativeTotal: cardSecondaryUsd,
                equivalentInBase: Math.round(cardSecondaryUsd * fxUsdToGtq * 100) / 100,
                fxRateToBase: fxUsdToGtq,
              },
            ]
          : [
              {
                currency: "USD",
                nativeTotal: totalDebtInBase,
                equivalentInBase: totalDebtInBase,
                fxRateToBase: 1,
              },
            ],
      totalInvestmentsValueInBase: invVal,
      totalInvestmentsCostInBase: invCost,
      totalInvestmentsReturnInBase: invGain,
      monthlyRecurringExpensesInBase: Math.round((internetAmt + rentAmt + powerAmt + phoneAmt) * 100) / 100,
      monthlyFixedRecurringInBase: Math.round((internetAmt + rentAmt + phoneAmt) * 100) / 100,
      monthlyVariableEstimateInBase: powerAmt,
      monthlyRecurringIncomeInBase: 0,
      upcomingUnpaid30dInBase,
      projectedFreeLiquidityInBase,
      netWorthInBase,
    },
    expensesByCategory,
    incomeByCategory,
  };
}
