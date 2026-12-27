import {
  DEFAULT_FINANCE_CATEGORIES,
  FINANCE_CATEGORY_MAP,
  isProductiveAssetType,
  normalizeCurrencyCode,
  type CardUrgency,
  type CreditCardCycleStatus,
  type FinanceAccount,
  type FinanceAccountWithCycle,
  type FinanceCurrencyDebtBreakdown,
  type FinanceDebt,
  type FinanceInvestment,
  type FinanceInvestmentWithMetrics,
  type FinanceRecurringFrequency,
  type FinanceTxType,
} from "../types";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function parseYmdParts(ymd: string): { year: number; month: number; day: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) {
    const now = new Date();
    return {
      year: now.getUTCFullYear(),
      month: now.getUTCMonth() + 1,
      day: now.getUTCDate(),
    };
  }
  return {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
  };
}

export function daysInMonthUtc(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

export function clampDayOfMonth(year: number, month1Based: number, day: number): string {
  const safeDay = Math.max(1, Math.min(daysInMonthUtc(year, month1Based), Math.round(day)));
  return `${year}-${pad2(month1Based)}-${pad2(safeDay)}`;
}

export function shiftYearMonth(
  year: number,
  month1Based: number,
  deltaMonths: number
): { year: number; month: number } {
  const zeroBased = year * 12 + (month1Based - 1) + deltaMonths;
  const nextYear = Math.floor(zeroBased / 12);
  const nextMonth = ((zeroBased % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

export function diffDaysYmd(fromYmd: string, toYmd: string): number {
  const a = parseYmdParts(fromYmd);
  const b = parseYmdParts(toYmd);
  const aMs = Date.UTC(a.year, a.month - 1, a.day);
  const bMs = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((bMs - aMs) / 86_400_000);
}

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const { year, month, day } = parseYmdParts(ymd);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Finds the next occurrence of a monthly day-of-month >= `todayYmd`.
 * Handles month lengths (28/29/30/31) and year rollovers cleanly.
 */
export function nextMonthlyDayOccurrence(todayYmd: string, dayOfMonth: number): string {
  const { year, month } = parseYmdParts(todayYmd);
  const thisMonthDate = clampDayOfMonth(year, month, dayOfMonth);
  if (thisMonthDate >= todayYmd) {
    return thisMonthDate;
  }
  const next = shiftYearMonth(year, month, 1);
  return clampDayOfMonth(next.year, next.month, dayOfMonth);
}

/**
 * Finds the most recent occurrence of a monthly day-of-month <= `todayYmd`.
 */
export function lastMonthlyDayOccurrence(todayYmd: string, dayOfMonth: number): string {
  const { year, month } = parseYmdParts(todayYmd);
  const thisMonthDate = clampDayOfMonth(year, month, dayOfMonth);
  if (thisMonthDate <= todayYmd) {
    return thisMonthDate;
  }
  const prev = shiftYearMonth(year, month, -1);
  return clampDayOfMonth(prev.year, prev.month, dayOfMonth);
}

/**
 * Computes the payment due date that follows a specific cut-off date.
 * Example: cut-off on the 15th, due on the 5th -> due date is 5th of NEXT month.
 * Example: cut-off on the 5th, due on the 25th -> due date is 25th of SAME month.
 */
export function paymentDueDateAfterCutOff(cutOffYmd: string, paymentDueDay: number): string {
  const { year, month } = parseYmdParts(cutOffYmd);
  const sameMonthDue = clampDayOfMonth(year, month, paymentDueDay);
  if (sameMonthDue > cutOffYmd) {
    return sameMonthDue;
  }
  const next = shiftYearMonth(year, month, 1);
  return clampDayOfMonth(next.year, next.month, paymentDueDay);
}

/**
 * Deterministic credit card & loan billing cycle calculator:
 * - Next cut-off date & days remaining
 * - Next payment due date & cycleKey (`YYYY-MM` of due date)
 * - Paid-this-cycle detection (silences remaining due reminders automatically)
 * - Credit utilization %
 * - Interest-free financing days if making a purchase today
 */
export function computeCreditCardCycle(
  account: Pick<
    FinanceAccount,
    | "account_type"
    | "current_balance"
    | "credit_limit"
    | "statement_balance"
    | "cut_off_day"
    | "payment_due_day"
    | "last_paid_cycle_key"
  > &
    Partial<
      Pick<
        FinanceAccount,
        | "currency"
        | "minimum_payment"
        | "available_credit"
        | "secondary_currency"
        | "secondary_balance"
        | "secondary_available_credit"
        | "secondary_statement_balance"
        | "secondary_minimum_payment"
        | "last_paid_min_cycle_key"
        | "last_statement_captured_at"
      >
    >,
  todayYmd: string,
  fxContext?: { baseCurrency?: string; fxRates?: Record<string, number> }
): CreditCardCycleStatus | null {
  if (account.account_type !== "credit_card" && account.account_type !== "loan") {
    return null;
  }

  const cutOffDay = account.cut_off_day;
  const dueDay = account.payment_due_day;

  const nextCutOffDate = cutOffDay ? nextMonthlyDayOccurrence(todayYmd, cutOffDay) : null;
  const lastCutOffDate = cutOffDay ? lastMonthlyDayOccurrence(todayYmd, cutOffDay) : null;
  const nextDueDate = dueDay ? nextMonthlyDayOccurrence(todayYmd, dueDay) : null;

  const daysUntilCutOff = nextCutOffDate ? diffDaysYmd(todayYmd, nextCutOffDate) : null;
  const daysUntilDue = nextDueDate ? diffDaysYmd(todayYmd, nextDueDate) : null;
  const cycleKey = nextDueDate ? nextDueDate.slice(0, 7) : null;

  const currentDebt = Math.max(0, Number(account.current_balance) || 0);
  const stmtBal =
    account.statement_balance !== null && account.statement_balance !== undefined
      ? Math.max(0, Number(account.statement_balance))
      : null;
  const minPay =
    account.minimum_payment !== null && account.minimum_payment !== undefined
      ? Math.max(0, Number(account.minimum_payment))
      : null;
  const amountDueEstimate = stmtBal !== null && stmtBal > 0 ? round2(stmtBal) : round2(currentDebt);
  const minimumDueEstimate = minPay !== null && minPay > 0 ? round2(minPay) : 0;

  const hasSecondary = Boolean(account.secondary_currency);
  const secDebt = hasSecondary ? Math.max(0, Number(account.secondary_balance) || 0) : 0;
  const secStmt =
    hasSecondary &&
    account.secondary_statement_balance !== null &&
    account.secondary_statement_balance !== undefined
      ? Math.max(0, Number(account.secondary_statement_balance))
      : null;
  const secMin =
    hasSecondary &&
    account.secondary_minimum_payment !== null &&
    account.secondary_minimum_payment !== undefined
      ? Math.max(0, Number(account.secondary_minimum_payment))
      : null;
  const secondaryAmountDueEstimate = hasSecondary
    ? secStmt !== null && secStmt > 0
      ? round2(secStmt)
      : round2(secDebt)
    : 0;
  const secondaryMinimumDueEstimate = hasSecondary && secMin !== null && secMin > 0 ? round2(secMin) : 0;

  const primaryZero = currentDebt <= 0.009 && (stmtBal === null || stmtBal <= 0.009);
  const secondaryZero = !hasSecondary || (secDebt <= 0.009 && (secStmt === null || secStmt <= 0.009));

  const isPaidThisCycle = Boolean(
    (cycleKey && account.last_paid_cycle_key === cycleKey) ||
      (primaryZero && secondaryZero)
  );

  const isMinimumPaidThisCycle = Boolean(
    isPaidThisCycle || (cycleKey && account.last_paid_min_cycle_key === cycleKey)
  );

  const capturedDateYmd = account.last_statement_captured_at
    ? String(account.last_statement_captured_at).slice(0, 10)
    : null;
  const needsFreshStatementCapture = Boolean(
    account.account_type === "credit_card" &&
      lastCutOffDate &&
      !isPaidThisCycle &&
      (!capturedDateYmd || capturedDateYmd < lastCutOffDate)
  );

  // Credit-limit utilization on shared bimonetary limits:
  // 1. Prefer bank-reported signed `available_credit` (exact bank FX + pending holds): used = limit - available.
  // 2. Otherwise combine primary debt + secondary debt converted into primary currency.
  let utilizationPct: number | null = null;
  if (account.credit_limit && account.credit_limit > 0) {
    let usedAgainstLimit: number;
    if (account.available_credit !== null && account.available_credit !== undefined) {
      usedAgainstLimit = Math.max(0, account.credit_limit - Number(account.available_credit));
    } else if (hasSecondary && account.secondary_currency && secDebt > 0) {
      const primaryCur = normalizeCurrencyCode(account.currency ?? "GTQ", "GTQ");
      const baseCur = normalizeCurrencyCode(fxContext?.baseCurrency ?? primaryCur, "GTQ");
      const secInPrimary = convertAmountBetweenCurrencies(
        secDebt,
        account.secondary_currency,
        primaryCur,
        baseCur,
        fxContext?.fxRates ?? {}
      );
      usedAgainstLimit = currentDebt + secInPrimary;
    } else {
      usedAgainstLimit = currentDebt;
    }
    utilizationPct = Math.round((usedAgainstLimit / account.credit_limit) * 1000) / 10;
  }

  let urgency: CardUrgency = "unconfigured";
  if (nextDueDate && daysUntilDue !== null) {
    if (isPaidThisCycle) {
      urgency = "paid";
    } else if (daysUntilDue <= 0) {
      urgency = "due_today";
    } else if (daysUntilDue <= 2) {
      urgency = "urgent_48h";
    } else if (daysUntilDue <= 5) {
      urgency = "upcoming_5d";
    } else {
      urgency = "safe";
    }
  }

  let daysOfFinancingIfBuyToday: number | null = null;
  if (account.account_type === "credit_card" && cutOffDay && dueDay) {
    const closingForPurchase = nextCutOffDate!;
    const purchaseDueDate = paymentDueDateAfterCutOff(closingForPurchase, dueDay);
    daysOfFinancingIfBuyToday = Math.max(0, diffDaysYmd(todayYmd, purchaseDueDate));
  }

  return {
    nextCutOffDate,
    lastCutOffDate,
    nextDueDate,
    daysUntilCutOff,
    daysUntilDue,
    cycleKey,
    isPaidThisCycle,
    isMinimumPaidThisCycle,
    needsFreshStatementCapture,
    amountDueEstimate,
    minimumDueEstimate,
    secondaryAmountDueEstimate,
    secondaryMinimumDueEstimate,
    utilizationPct,
    urgency,
    daysOfFinancingIfBuyToday,
  };
}

/**
 * Recommends which active credit card gives the maximum interest-free financing window today
 * (tie-breaking by lower credit utilization).
 */
export function recommendBestCardForToday(
  accounts: FinanceAccountWithCycle[]
): {
  accountId: string;
  name: string;
  last4: string;
  daysOfFinancing: number;
  nextCutOffDate: string;
} | null {
  const candidates = accounts.filter((a) => {
    if (
      !a.is_active ||
      a.account_type !== "credit_card" ||
      a.cycle?.daysOfFinancingIfBuyToday === null ||
      a.cycle?.daysOfFinancingIfBuyToday === undefined ||
      !a.cycle?.nextCutOffDate
    ) {
      return false;
    }
    // Never recommend a maxed-out or over-limit card with zero/negative available credit or >=100% shared-limit utilization
    const primaryNoRoom =
      a.available_credit !== null &&
      a.available_credit !== undefined &&
      a.available_credit <= 0;
    const secondaryNoRoom =
      a.secondary_available_credit !== null &&
      a.secondary_available_credit !== undefined &&
      a.secondary_available_credit <= 0;
    const maxedOut =
      a.cycle?.utilizationPct !== null &&
      a.cycle?.utilizationPct !== undefined &&
      a.cycle.utilizationPct >= 100;
    if (maxedOut || (primaryNoRoom && (!a.secondary_currency || secondaryNoRoom))) {
      return false;
    }
    return true;
  });
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const daysDiff =
      (b.cycle?.daysOfFinancingIfBuyToday ?? 0) - (a.cycle?.daysOfFinancingIfBuyToday ?? 0);
    if (daysDiff !== 0) return daysDiff;
    return (a.cycle?.utilizationPct ?? 0) - (b.cycle?.utilizationPct ?? 0);
  });

  const best = candidates[0]!;
  return {
    accountId: best.id,
    name: best.name,
    last4: best.last4,
    daysOfFinancing: best.cycle!.daysOfFinancingIfBuyToday!,
    nextCutOffDate: best.cycle!.nextCutOffDate!,
  };
}

/**
 * Advances a recurring subscription/bill/installment due date by one cadence step
 * while preserving the configured `billingDay` cleanly across short months.
 */
export function advanceRecurringDueDate(
  currentDueDateYmd: string,
  frequency: FinanceRecurringFrequency,
  billingDay?: number | null
): string {
  const { year, month, day } = parseYmdParts(currentDueDateYmd);
  const anchorDay = billingDay ?? day;

  switch (frequency) {
    case "weekly":
      return addDaysYmd(currentDueDateYmd, 7);
    case "biweekly":
      return addDaysYmd(currentDueDateYmd, 14);
    case "monthly": {
      const next = shiftYearMonth(year, month, 1);
      return clampDayOfMonth(next.year, next.month, anchorDay);
    }
    case "quarterly": {
      const next = shiftYearMonth(year, month, 3);
      return clampDayOfMonth(next.year, next.month, anchorDay);
    }
    case "yearly":
      return clampDayOfMonth(year + 1, month, anchorDay);
  }
}

/**
 * Normalizes any recurring cadence to an exact monthly run-rate (KPI dashboard best practice).
 */
export function normalizeMonthlyAmount(
  amount: number,
  frequency: FinanceRecurringFrequency
): number {
  const safe = Math.max(0, Number(amount) || 0);
  switch (frequency) {
    case "weekly":
      return round2((safe * 52) / 12);
    case "biweekly":
      return round2((safe * 26) / 12);
    case "monthly":
      return round2(safe);
    case "quarterly":
      return round2(safe / 3);
    case "yearly":
      return round2(safe / 12);
  }
}

const DEFAULT_FALLBACK_RATES_TO_GTQ: Record<string, number> = {
  GTQ: 1,
  USD: 7.75,
  EUR: 8.45,
  MXN: 0.41,
};

/**
 * Converts an amount from native `currency` into `baseCurrency` (default GTQ)
 * using user-configured `fxRates` (where fxRates[CODE] = units of baseCurrency per 1 CODE).
 */
export function convertToBaseCurrency(
  amount: number,
  currency: string,
  baseCurrency = "GTQ",
  fxRates: Record<string, number> = {}
): { fxRateToBase: number; amountInBase: number } {
  const src = normalizeCurrencyCode(currency, baseCurrency);
  const base = normalizeCurrencyCode(baseCurrency, "GTQ");
  const safeAmount = Number.isFinite(amount) ? amount : 0;

  if (src === base) {
    return { fxRateToBase: 1, amountInBase: round2(safeAmount) };
  }

  const direct = fxRates[src];
  if (typeof direct === "number" && Number.isFinite(direct) && direct > 0) {
    return {
      fxRateToBase: Math.round(direct * 1_000_000) / 1_000_000,
      amountInBase: round2(safeAmount * direct),
    };
  }

  // Fallback cross-rate via GTQ reference table so conversions never divide by zero or return NaN
  const srcToGtq = DEFAULT_FALLBACK_RATES_TO_GTQ[src] ?? 1;
  const baseToGtq = DEFAULT_FALLBACK_RATES_TO_GTQ[base] ?? 1;
  const cross = baseToGtq > 0 ? srcToGtq / baseToGtq : 1;
  return {
    fxRateToBase: Math.round(cross * 1_000_000) / 1_000_000,
    amountInBase: round2(safeAmount * cross),
  };
}

/**
 * Converts an amount between any two currency codes using the user's configured
 * base currency and FX rates, guaranteeing exact identity when currencies match.
 */
export function convertAmountBetweenCurrencies(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  baseCurrency: string,
  fxRates: Record<string, number>
): number {
  const safe = Number.isFinite(amount) ? amount : 0;
  const src = normalizeCurrencyCode(fromCurrency, baseCurrency);
  const dst = normalizeCurrencyCode(toCurrency, baseCurrency);
  if (src === dst) return round2(safe);
  const inBase = convertToBaseCurrency(safe, src, baseCurrency, fxRates).amountInBase;
  const dstPerUnit = convertToBaseCurrency(1, dst, baseCurrency, fxRates).fxRateToBase;
  if (dstPerUnit <= 0) return round2(inBase);
  return round2(inBase / dstPerUnit);
}

/**
 * Profit-first withdrawal split preserving totalReturn and Net Worth invariants:
 * - Realizes available unrealized gain first (`currentValue - investedCapital`).
 * - Returns invested principal second.
 * - Any sale amount above book value (`currentValue`) is captured as realized gain.
 */
export function computeWithdrawalSplit(params: {
  currentValue: number;
  investedCapital: number;
  withdrawalAmount: number;
}): {
  nextCurrentValue: number;
  nextInvestedCapital: number;
  valueDelta: number;
  principalDelta: number;
  realizedDelta: number;
} {
  const currentValue = Math.max(0, round2(params.currentValue));
  const investedCapital = Math.max(0, round2(params.investedCapital));
  const withdrawal = Math.max(0, round2(params.withdrawalAmount));

  const valueDelta = round2(Math.min(currentValue, withdrawal));
  const availableGain = round2(Math.max(0, currentValue - investedCapital));
  const excessAboveBook = round2(Math.max(0, withdrawal - currentValue));
  const realizedFromGain = round2(Math.min(valueDelta, availableGain));
  const principalDelta = round2(
    Math.min(investedCapital, Math.max(0, valueDelta - realizedFromGain))
  );
  const realizedDelta = round2(realizedFromGain + excessAboveBook);

  return {
    nextCurrentValue: round2(Math.max(0, currentValue - valueDelta)),
    nextInvestedCapital: round2(Math.max(0, investedCapital - principalDelta)),
    valueDelta,
    principalDelta,
    realizedDelta,
  };
}

/**
 * Deterministic investment return calculator (unrealized + realized + dividends - operating_expenses + payback %).
 */
export function computeInvestmentMetrics(
  inv: FinanceInvestment,
  baseCurrency: string,
  fxRates: Record<string, number>
): FinanceInvestmentWithMetrics {
  const invested = Math.max(0, Number(inv.invested_capital) || 0);
  const current = Math.max(0, Number(inv.current_value) || 0);
  const realized = Number(inv.realized_gains) || 0;
  const dividends = Math.max(0, Number(inv.dividends_received) || 0);
  const operatingExpenses = Math.max(0, Number(inv.operating_expenses) || 0);

  const unrealizedGain = round2(current - invested);
  const operatingCashflowNet = round2(realized + dividends - operatingExpenses);
  const totalReturn = round2(unrealizedGain + operatingCashflowNet);
  const roiPct =
    invested > 0 ? Math.round((totalReturn / invested) * 1000) / 10 : null;
  const paybackPct =
    invested > 0 ? Math.round((operatingCashflowNet / invested) * 1000) / 10 : null;

  const { amountInBase: investedCapitalInBase } = convertToBaseCurrency(
    invested,
    inv.currency,
    baseCurrency,
    fxRates
  );
  const { amountInBase: currentValueInBase } = convertToBaseCurrency(
    current,
    inv.currency,
    baseCurrency,
    fxRates
  );
  const { amountInBase: operatingExpensesInBase } = convertToBaseCurrency(
    operatingExpenses,
    inv.currency,
    baseCurrency,
    fxRates
  );
  const { amountInBase: operatingCashflowNetInBase } = convertToBaseCurrency(
    operatingCashflowNet,
    inv.currency,
    baseCurrency,
    fxRates
  );
  const { amountInBase: totalReturnInBase } = convertToBaseCurrency(
    totalReturn,
    inv.currency,
    baseCurrency,
    fxRates
  );

  const expectedMonthly =
    typeof inv.expected_monthly_yield === "number" &&
    Number.isFinite(inv.expected_monthly_yield) &&
    inv.expected_monthly_yield >= 0
      ? round2(inv.expected_monthly_yield)
      : null;
  const expectedMonthlyYieldInBase =
    expectedMonthly !== null
      ? convertToBaseCurrency(
          expectedMonthly,
          inv.currency,
          baseCurrency,
          fxRates
        ).amountInBase
      : null;
  const remainingToPayback = round2(
    Math.max(0, invested - Math.max(0, operatingCashflowNet))
  );
  const { amountInBase: remainingToPaybackInBase } = convertToBaseCurrency(
    remainingToPayback,
    inv.currency,
    baseCurrency,
    fxRates
  );
  const defaultEstimatedPaybackMonths =
    invested <= 0
      ? null
      : remainingToPayback <= 0
        ? 0
        : expectedMonthly !== null && expectedMonthly > 0
          ? Math.round((remainingToPayback / expectedMonthly) * 10) / 10
          : null;
  const defaultMonthlyYieldOnCostPct =
    invested > 0 && expectedMonthly !== null && expectedMonthly > 0
      ? Math.round((expectedMonthly / invested) * 1000) / 10
      : null;

  return {
    ...inv,
    operating_expenses: operatingExpenses,
    expected_monthly_yield: expectedMonthly,
    yield_payout_day:
      typeof inv.yield_payout_day === "number" &&
      Number.isInteger(inv.yield_payout_day) &&
      inv.yield_payout_day >= 1 &&
      inv.yield_payout_day <= 31
        ? inv.yield_payout_day
        : null,
    isProductive: isProductiveAssetType(inv.asset_type),
    unrealizedGain,
    operatingCashflowNet,
    totalReturn,
    roiPct,
    paybackPct,
    investedCapitalInBase,
    currentValueInBase,
    operatingExpensesInBase,
    operatingCashflowNetInBase,
    totalReturnInBase,
    monthGrossYield: 0,
    monthExpensesAndLosses: 0,
    monthNetCashflow: 0,
    monthPaidToAccounts: 0,
    monthGrossYieldInBase: 0,
    monthNetCashflowInBase: 0,
    monthPaidToAccountsInBase: 0,
    avgMonthlyNet: 0,
    avgMonthlyNetInBase: 0,
    activeMonthsCount: 0,
    expectedMonthlyYieldInBase,
    remainingToPayback,
    remainingToPaybackInBase,
    estimatedPaybackMonths: defaultEstimatedPaybackMonths,
    monthlyYieldOnCostPct: defaultMonthlyYieldOnCostPct,
    monthlyHistory: [],
  };
}

function normalizeSearchText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Deterministic Spanish keyword classifier for transactions when no explicit category_slug
 * was provided or when an unmapped label needs normalization.
 */
export function inferFinanceCategorySlug(
  rawText: string,
  txType: FinanceTxType,
  explicitSlug?: string | null
): string {
  const cleanExplicit = (explicitSlug ?? "").trim().toLowerCase();
  if (cleanExplicit && FINANCE_CATEGORY_MAP.has(cleanExplicit)) {
    return cleanExplicit;
  }

  if (txType === "card_payment") return "pago_tarjeta";
  if (txType === "debt_payment") return "cuotas_deudas";
  if (txType === "balance_adjustment") return "ajuste_arqueo";
  if (txType === "transfer") return "transferencia";
  if (txType === "investment_buy") return "aporte_inversion";
  if (txType === "investment_sell") return "retiro_inversion";
  if (txType === "investment_loss") return "perdida_inversion";
  if (txType === "investment_expense") return "gasto_inversion";
  if (txType === "investment_yield") {
    const norm = normalizeSearchText(rawText);
    if (/\b(dividendo|dividendos|interes|intereses|plazo fijo)\b/.test(norm)) {
      return "dividendos_intereses";
    }
    return "ganancia_inversion";
  }

  const desiredKind = txType === "income" ? "income" : "expense";
  const norm = normalizeSearchText(rawText);

  if (norm) {
    for (const cat of DEFAULT_FINANCE_CATEGORIES) {
      if (cat.kind !== desiredKind) continue;
      if (cat.keywords.some((kw) => norm.includes(kw))) {
        return cat.slug;
      }
    }
  }

  return desiredKind === "income" ? "otros_ingresos" : "otros_gastos";
}

/**
 * Aggregates total active debt (credit cards primary + secondary, legacy loans,
 * and active general debts) grouped by native currency with base-currency equivalents.
 */
export function computeDebtCurrencyBreakdown(
  accounts: Array<
    Pick<
      FinanceAccount,
      | "account_type"
      | "is_active"
      | "currency"
      | "current_balance"
      | "secondary_currency"
      | "secondary_balance"
    >
  >,
  debts: Array<Pick<FinanceDebt, "status" | "currency" | "remaining_balance">>,
  baseCurrency: string,
  fxRates: Record<string, number>
): FinanceCurrencyDebtBreakdown[] {
  const normBase = normalizeCurrencyCode(baseCurrency, "GTQ");
  const totalsByCur = new Map<string, number>();

  const add = (rawCur: string | null | undefined, amount: number) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const code = normalizeCurrencyCode(rawCur, normBase);
    totalsByCur.set(code, round2((totalsByCur.get(code) ?? 0) + amount));
  };

  for (const acc of accounts) {
    if (!acc.is_active) continue;
    if (acc.account_type !== "credit_card" && acc.account_type !== "loan") continue;
    add(acc.currency, Math.max(0, Number(acc.current_balance) || 0));
    if (acc.secondary_currency) {
      add(acc.secondary_currency, Math.max(0, Number(acc.secondary_balance) || 0));
    }
  }

  for (const d of debts) {
    if (d.status !== "active") continue;
    add(d.currency, Math.max(0, Number(d.remaining_balance) || 0));
  }

  return [...totalsByCur.entries()]
    .map(([currency, nativeTotal]) => {
      const conv = convertToBaseCurrency(nativeTotal, currency, normBase, fxRates);
      return {
        currency,
        nativeTotal: round2(nativeTotal),
        equivalentInBase: conv.amountInBase,
        fxRateToBase: conv.fxRateToBase,
      };
    })
    .sort((a, b) => {
      if (a.currency === normBase && b.currency !== normBase) return -1;
      if (b.currency === normBase && a.currency !== normBase) return 1;
      return b.equivalentInBase - a.equivalentInBase;
    });
}
