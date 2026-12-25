import {
  formatAccountDisplayName,
  type FinanceAccountWithCycle,
  type FinanceDebtWithMetrics,
} from "../types";
import {
  convertToBaseCurrency,
  parseYmdParts,
  round2,
  shiftYearMonth,
} from "./billing-cycle";

/**
 * Conservative reference monthly revolving interest rate for Guatemalan credit cards (~48% APR)
 * used transparently with an estimated flag when the user has not set their exact statement rate.
 */
export const DEFAULT_ESTIMATED_CARD_MONTHLY_RATE_PCT = 4.0;
const MAX_SIMULATION_MONTHS = 120;

export type DebtPayoffStrategy = "avalanche" | "snowball";

export interface CardInterestBleed {
  accountId: string;
  label: string;
  balanceInBase: number;
  monthlyRatePct: number;
  isRateEstimated: boolean;
  monthlyInterestInBase: number;
  annualizedInterestInBase: number;
}

export interface DebtPayoffScheduleItem {
  id: string;
  kind: "credit_card" | "general_debt";
  label: string;
  startingBalanceInBase: number;
  monthlyRatePct: number;
  isRateEstimated: boolean;
  minimumPaymentInBase: number;
  payoffMonthIndex: number | null; // 1-based month offset; null if >120m
  payoffMonthYm: string | null; // YYYY-MM
  totalInterestPaidInBase: number;
}

export interface DebtPayoffCurvePoint {
  monthOffset: number;
  monthYm: string;
  acceleratedRemainingInBase: number;
  baselineRemainingInBase: number;
}

export interface DebtPayoffSimulation {
  strategy: DebtPayoffStrategy;
  extraMonthlyInBase: number;
  totalStartingDebtInBase: number;
  totalCardDebtInBase: number;
  totalGeneralDebtInBase: number;
  totalMinimumMonthlyInBase: number;
  currentMonthlyInterestBleedInBase: number;
  hasEstimatedRates: boolean;
  cardInterestBreakdown: CardInterestBleed[];
  cardFreeMonths: number | null;
  cardFreeYm: string | null;
  debtFreeMonths: number | null;
  debtFreeYm: string | null;
  baselineDebtFreeMonths: number | null;
  baselineDebtFreeYm: string | null;
  monthsSaved: number;
  totalInterestPaidInBase: number;
  baselineInterestPaidInBase: number;
  interestSavedInBase: number;
  cappedAtMaxHorizon: boolean;
  payoffOrder: DebtPayoffScheduleItem[];
  curve: DebtPayoffCurvePoint[];
}

const SPANISH_SHORT_MONTHS = [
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
] as const;

export function formatYmShortEs(ym: string | null): string {
  if (!ym) return "—";
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return ym;
  const monIdx = Number(m[2]) - 1;
  return `${SPANISH_SHORT_MONTHS[monIdx] ?? m[2]} ${m[1]}`;
}

export function computeCardMonthlyInterestCost(
  card: FinanceAccountWithCycle
): CardInterestBleed {
  const configured = card.monthly_interest_rate_pct;
  const isRateEstimated =
    configured === null || configured === undefined || !Number.isFinite(configured);
  const monthlyRatePct = isRateEstimated
    ? DEFAULT_ESTIMATED_CARD_MONTHLY_RATE_PCT
    : round2(Math.max(0, Math.min(25, configured)));

  const balanceInBase = round2(Math.max(0, card.balanceInBase));
  const monthlyInterestInBase = round2(balanceInBase * (monthlyRatePct / 100));
  const annualizedInterestInBase = round2(monthlyInterestInBase * 12);

  return {
    accountId: card.id,
    label: formatAccountDisplayName(card),
    balanceInBase,
    monthlyRatePct,
    isRateEstimated,
    monthlyInterestInBase,
    annualizedInterestInBase,
  };
}

interface InternalLiability {
  id: string;
  kind: "credit_card" | "general_debt";
  label: string;
  startingBalance: number;
  balance: number;
  monthlyRatePct: number;
  isRateEstimated: boolean;
  minPayment: number;
  payoffMonthIndex: number | null;
  interestPaid: number;
}

function runAmortizationPass(params: {
  liabilities: InternalLiability[];
  extraMonthly: number;
  strategy: DebtPayoffStrategy;
  startYear: number;
  startMonth: number;
}): {
  items: InternalLiability[];
  cardFreeMonths: number | null;
  debtFreeMonths: number | null;
  totalInterestPaid: number;
  monthlyRemaining: number[];
  capped: boolean;
} {
  const items = params.liabilities.map((l) => ({ ...l }));
  const totalBaseMinimumBudget = round2(
    items.reduce((sum, item) => sum + item.minPayment, 0)
  );
  // Total monthly cash dedicated to debt payoff (minimums + freed minimums + extra snowball)
  const monthlyDebtBudget = round2(
    totalBaseMinimumBudget + Math.max(0, params.extraMonthly)
  );

  const hasCardsInitially = items.some((i) => i.kind === "credit_card" && i.balance > 0.01);
  let cardFreeMonths: number | null = hasCardsInitially ? null : 0;
  let debtFreeMonths: number | null =
    items.every((i) => i.balance <= 0.01) ? 0 : null;
  let totalInterestPaid = 0;

  const monthlyRemaining: number[] = [
    round2(items.reduce((sum, i) => sum + i.balance, 0)),
  ];

  if (debtFreeMonths === 0 || monthlyDebtBudget <= 0) {
    return {
      items,
      cardFreeMonths,
      debtFreeMonths,
      totalInterestPaid: 0,
      monthlyRemaining,
      capped: debtFreeMonths === null,
    };
  }

  for (let m = 1; m <= MAX_SIMULATION_MONTHS; m++) {
    // 1. Accrue monthly interest on active balances
    for (const item of items) {
      if (item.balance <= 0.01) continue;
      if (item.monthlyRatePct > 0) {
        const interest = round2(item.balance * (item.monthlyRatePct / 100));
        item.balance = round2(item.balance + interest);
        item.interestPaid = round2(item.interestPaid + interest);
        totalInterestPaid = round2(totalInterestPaid + interest);
      }
    }

    let budgetLeft = monthlyDebtBudget;

    // 2. Pay required minimums on every active liability first
    for (const item of items) {
      if (item.balance <= 0.01 || budgetLeft <= 0) continue;
      const reqMin = item.minPayment > 0 ? item.minPayment : 0;
      if (reqMin <= 0) continue;
      const pay = round2(Math.min(item.balance, reqMin, budgetLeft));
      item.balance = round2(Math.max(0, item.balance - pay));
      budgetLeft = round2(Math.max(0, budgetLeft - pay));
      if (item.balance <= 0.01 && item.payoffMonthIndex === null) {
        item.balance = 0;
        item.payoffMonthIndex = m;
      }
    }

    // 3. Direct all remaining budget (extra + rolled-over minimums) to priority target
    while (budgetLeft > 0.01) {
      const active = items.filter((i) => i.balance > 0.01);
      if (active.length === 0) break;

      active.sort((a, b) => {
        if (params.strategy === "avalanche") {
          if (b.monthlyRatePct !== a.monthlyRatePct) {
            return b.monthlyRatePct - a.monthlyRatePct;
          }
          return a.balance - b.balance;
        }
        // Snowball: smallest remaining balance first (tie-break higher interest)
        if (a.balance !== b.balance) {
          return a.balance - b.balance;
        }
        return b.monthlyRatePct - a.monthlyRatePct;
      });

      const target = active[0]!;
      const pay = round2(Math.min(target.balance, budgetLeft));
      target.balance = round2(Math.max(0, target.balance - pay));
      budgetLeft = round2(Math.max(0, budgetLeft - pay));
      if (target.balance <= 0.01 && target.payoffMonthIndex === null) {
        target.balance = 0;
        target.payoffMonthIndex = m;
      }
    }

    const totalRem = round2(items.reduce((sum, i) => sum + i.balance, 0));
    monthlyRemaining.push(totalRem);

    if (
      cardFreeMonths === null &&
      items.filter((i) => i.kind === "credit_card").every((i) => i.balance <= 0.01)
    ) {
      cardFreeMonths = m;
    }

    if (totalRem <= 0.01) {
      debtFreeMonths = m;
      break;
    }
  }

  return {
    items,
    cardFreeMonths,
    debtFreeMonths,
    totalInterestPaid: round2(totalInterestPaid),
    monthlyRemaining,
    capped: debtFreeMonths === null,
  };
}

/**
 * Pure deterministic Debt Payoff Simulator (Avalanche vs. Snowball):
 * Models revolving credit card interest + fixed/flexible general debts to compute
 * real Card-Free & Debt-Free dates, interest savings, and visual payoff trajectories.
 */
export function simulateDebtPayoffPlan(params: {
  accounts: FinanceAccountWithCycle[];
  debts: FinanceDebtWithMetrics[];
  extraMonthlyInBase: number;
  strategy: DebtPayoffStrategy;
  today: string;
  baseCurrency: string;
  fxRates: Record<string, number>;
}): DebtPayoffSimulation {
  const { accounts, debts, strategy, today, baseCurrency, fxRates } = params;
  const extraMonthly = round2(Math.max(0, Number(params.extraMonthlyInBase) || 0));
  const { year: startYear, month: startMonth } = parseYmdParts(today);

  const offsetToYm = (offset: number | null): string | null => {
    if (offset === null) return null;
    const shifted = shiftYearMonth(startYear, startMonth, offset);
    return `${shifted.year}-${String(shifted.month).padStart(2, "0")}`;
  };

  const activeCards = accounts.filter(
    (a) => a.is_active && a.account_type === "credit_card" && a.balanceInBase > 0.01
  );
  const activeLoans = accounts.filter(
    (a) => a.is_active && a.account_type === "loan" && a.balanceInBase > 0.01
  );
  const activeGeneralDebts = debts.filter(
    (d) => d.status === "active" && d.remainingInBase > 0.01
  );

  const cardInterestBreakdown = activeCards
    .map((card) => computeCardMonthlyInterestCost(card))
    .sort((a, b) => b.monthlyInterestInBase - a.monthlyInterestInBase);

  const liabilities: InternalLiability[] = [];

  for (const card of activeCards) {
    const bleed = computeCardMonthlyInterestCost(card);
    const pMin = card.cycle?.minimumDueEstimate ?? card.minimum_payment ?? 0;
    const sMin = card.secondary_currency
      ? card.cycle?.secondaryMinimumDueEstimate ?? card.secondary_minimum_payment ?? 0
      : 0;
    const configuredMinBase = round2(
      (pMin > 0
        ? convertToBaseCurrency(pMin, card.currency, baseCurrency, fxRates).amountInBase
        : 0) +
        (card.secondary_currency && sMin > 0
          ? convertToBaseCurrency(sMin, card.secondary_currency, baseCurrency, fxRates)
              .amountInBase
          : 0)
    );
    // Floor prevents infinite loops when a card has no minimum configured
    const minPayment =
      configuredMinBase > 0
        ? configuredMinBase
        : round2(Math.max(bleed.balanceInBase * 0.05, bleed.monthlyInterestInBase + 50));

    liabilities.push({
      id: `card:${card.id}`,
      kind: "credit_card",
      label: bleed.label,
      startingBalance: bleed.balanceInBase,
      balance: bleed.balanceInBase,
      monthlyRatePct: bleed.monthlyRatePct,
      isRateEstimated: bleed.isRateEstimated,
      minPayment,
      payoffMonthIndex: null,
      interestPaid: 0,
    });
  }

  for (const loan of activeLoans) {
    const bal = round2(loan.balanceInBase);
    const minPay =
      loan.minimum_payment && loan.minimum_payment > 0
        ? convertToBaseCurrency(loan.minimum_payment, loan.currency, baseCurrency, fxRates)
            .amountInBase
        : 0;
    liabilities.push({
      id: `loan:${loan.id}`,
      kind: "general_debt",
      label: formatAccountDisplayName(loan),
      startingBalance: bal,
      balance: bal,
      monthlyRatePct: 0,
      isRateEstimated: false,
      minPayment: round2(minPay),
      payoffMonthIndex: null,
      interestPaid: 0,
    });
  }

  for (const debt of activeGeneralDebts) {
    const bal = round2(debt.remainingInBase);
    const minPay =
      debt.monthly_payment && debt.monthly_payment > 0
        ? convertToBaseCurrency(debt.monthly_payment, debt.currency, baseCurrency, fxRates)
            .amountInBase
        : 0;
    liabilities.push({
      id: `debt:${debt.id}`,
      kind: "general_debt",
      label: `${debt.creditor}${debt.title ? ` (${debt.title})` : ""}`,
      startingBalance: bal,
      balance: bal,
      monthlyRatePct: 0,
      isRateEstimated: false,
      minPayment: round2(minPay),
      payoffMonthIndex: null,
      interestPaid: 0,
    });
  }

  const totalCardDebtInBase = round2(
    liabilities
      .filter((l) => l.kind === "credit_card")
      .reduce((sum, l) => sum + l.startingBalance, 0)
  );
  const totalGeneralDebtInBase = round2(
    liabilities
      .filter((l) => l.kind === "general_debt")
      .reduce((sum, l) => sum + l.startingBalance, 0)
  );
  const totalStartingDebtInBase = round2(totalCardDebtInBase + totalGeneralDebtInBase);
  const totalMinimumMonthlyInBase = round2(
    liabilities.reduce((sum, l) => sum + l.minPayment, 0)
  );
  const currentMonthlyInterestBleedInBase = round2(
    cardInterestBreakdown.reduce((sum, c) => sum + c.monthlyInterestInBase, 0)
  );
  const hasEstimatedRates = cardInterestBreakdown.some((c) => c.isRateEstimated);

  const baseline = runAmortizationPass({
    liabilities,
    extraMonthly: 0,
    strategy,
    startYear,
    startMonth,
  });

  const accelerated = runAmortizationPass({
    liabilities,
    extraMonthly,
    strategy,
    startYear,
    startMonth,
  });

  const maxLen = Math.max(
    baseline.monthlyRemaining.length,
    accelerated.monthlyRemaining.length
  );
  // Downsample curve cleanly to <= 24 points so SVG renders crisply across any horizon
  const step = maxLen > 24 ? Math.ceil((maxLen - 1) / 23) : 1;
  const curve: DebtPayoffCurvePoint[] = [];
  for (let i = 0; i < maxLen; i += step) {
    const accelVal =
      accelerated.monthlyRemaining[Math.min(i, accelerated.monthlyRemaining.length - 1)] ?? 0;
    const baseVal =
      baseline.monthlyRemaining[Math.min(i, baseline.monthlyRemaining.length - 1)] ?? 0;
    curve.push({
      monthOffset: i,
      monthYm: offsetToYm(i)!,
      acceleratedRemainingInBase: accelVal,
      baselineRemainingInBase: baseVal,
    });
  }
  const lastIdx = maxLen - 1;
  if (curve.length === 0 || curve[curve.length - 1]!.monthOffset !== lastIdx) {
    curve.push({
      monthOffset: lastIdx,
      monthYm: offsetToYm(lastIdx)!,
      acceleratedRemainingInBase:
        accelerated.monthlyRemaining[accelerated.monthlyRemaining.length - 1] ?? 0,
      baselineRemainingInBase:
        baseline.monthlyRemaining[baseline.monthlyRemaining.length - 1] ?? 0,
    });
  }

  const payoffOrder: DebtPayoffScheduleItem[] = [...accelerated.items]
    .sort((a, b) => {
      const ma = a.payoffMonthIndex ?? 999;
      const mb = b.payoffMonthIndex ?? 999;
      if (ma !== mb) return ma - mb;
      return a.startingBalance - b.startingBalance;
    })
    .map((item) => ({
      id: item.id,
      kind: item.kind,
      label: item.label,
      startingBalanceInBase: item.startingBalance,
      monthlyRatePct: item.monthlyRatePct,
      isRateEstimated: item.isRateEstimated,
      minimumPaymentInBase: item.minPayment,
      payoffMonthIndex: item.payoffMonthIndex,
      payoffMonthYm: offsetToYm(item.payoffMonthIndex),
      totalInterestPaidInBase: item.interestPaid,
    }));

  const interestSavedInBase = round2(
    Math.max(0, baseline.totalInterestPaid - accelerated.totalInterestPaid)
  );
  const monthsSaved =
    accelerated.debtFreeMonths !== null
      ? Math.max(
          0,
          (baseline.debtFreeMonths ?? MAX_SIMULATION_MONTHS) -
            accelerated.debtFreeMonths
        )
      : 0;

  return {
    strategy,
    extraMonthlyInBase: extraMonthly,
    totalStartingDebtInBase,
    totalCardDebtInBase,
    totalGeneralDebtInBase,
    totalMinimumMonthlyInBase,
    currentMonthlyInterestBleedInBase,
    hasEstimatedRates,
    cardInterestBreakdown,
    cardFreeMonths: accelerated.cardFreeMonths,
    cardFreeYm: offsetToYm(accelerated.cardFreeMonths),
    debtFreeMonths: accelerated.debtFreeMonths,
    debtFreeYm: offsetToYm(accelerated.debtFreeMonths),
    baselineDebtFreeMonths: baseline.debtFreeMonths,
    baselineDebtFreeYm: offsetToYm(baseline.debtFreeMonths),
    monthsSaved,
    totalInterestPaidInBase: accelerated.totalInterestPaid,
    baselineInterestPaidInBase: baseline.totalInterestPaid,
    interestSavedInBase,
    cappedAtMaxHorizon: accelerated.capped,
    payoffOrder,
    curve,
  };
}
