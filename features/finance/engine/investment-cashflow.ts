import {
  convertAmountBetweenCurrencies,
  convertToBaseCurrency,
} from "./billing-cycle";
import type {
  FinanceInvestmentMonthlyPoint,
  FinanceInvestmentWithMetrics,
} from "../types";

const SHORT_MONTHS_ES = [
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

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function shiftMonthYm(endMonth: string, deltaMonths: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(endMonth.trim());
  const baseYear = m ? Number(m[1]) : 2026;
  const baseMonth = m ? Number(m[2]) : 1;
  const total = baseYear * 12 + (baseMonth - 1) + deltaMonths;
  const y = Math.floor(total / 12);
  const mo = ((total % 12) + 12) % 12;
  return `${y}-${String(mo + 1).padStart(2, "0")}`;
}

function shortMonthLabel(ym: string): string {
  const mo = Number(ym.slice(5, 7));
  return SHORT_MONTHS_ES[(mo - 1 + 12) % 12] ?? ym.slice(5, 7);
}

export interface InvestmentCashflowTxInput {
  tx_date: string;
  tx_type: string;
  amount: number;
  currency: string;
  amount_in_base: number;
  account_id: string | null;
  investment_id: string | null;
}

/**
 * Helper for fixed-income / certificate / fund forms:
 * converts an annual interest/yield percentage into monthly cashflow in native currency.
 */
export function computeMonthlyYieldFromAnnualRate(
  capital: number,
  annualRatePct: number
): number {
  if (!Number.isFinite(capital) || !Number.isFinite(annualRatePct)) return 0;
  if (capital <= 0 || annualRatePct <= 0) return 0;
  return round2((capital * (annualRatePct / 100)) / 12);
}

/**
 * Enriches an investment with 6-month per-month cashflow history, selected-month yield,
 * real monthly average (without diluting brand-new investments across empty past months),
 * payback remaining, and estimated months to recover invested capital.
 *
 * Strictly ignores normal personal `expense` transactions (investment_id === null),
 * so spending profits on life expenses never reduces what an investment generated.
 */
export function enrichInvestmentWithMonthlyCashflow(params: {
  investment: FinanceInvestmentWithMetrics;
  transactions: ReadonlyArray<InvestmentCashflowTxInput>;
  selectedMonth: string; // YYYY-MM
  baseCurrency: string;
  fxRates: Record<string, number>;
  monthsCount?: number;
}): FinanceInvestmentWithMetrics {
  const {
    investment,
    transactions,
    selectedMonth,
    baseCurrency,
    fxRates,
    monthsCount = 6,
  } = params;

  const months: string[] = [];
  for (let i = -(monthsCount - 1); i <= 0; i += 1) {
    months.push(shiftMonthYm(selectedMonth, i));
  }

  const bucketByMonth = new Map<string, FinanceInvestmentMonthlyPoint>();
  for (const ym of months) {
    bucketByMonth.set(ym, {
      month: ym,
      label: shortMonthLabel(ym),
      grossYield: 0,
      expensesAndLosses: 0,
      netCashflow: 0,
      paidToAccounts: 0,
      contributions: 0,
      withdrawals: 0,
    });
  }

  let earliestTxMonth: string | null = null;
  for (const tx of transactions) {
    if (!tx.investment_id || tx.investment_id !== investment.id) continue;
    const ym = tx.tx_date.slice(0, 7);
    const bucket = bucketByMonth.get(ym);
    if (!bucket) continue;

    if (!earliestTxMonth || ym < earliestTxMonth) {
      earliestTxMonth = ym;
    }

    const amtInInvCur = convertAmountBetweenCurrencies(
      Math.max(0, Number(tx.amount) || 0),
      tx.currency || baseCurrency,
      investment.currency,
      baseCurrency,
      fxRates
    );

    if (tx.tx_type === "investment_yield") {
      bucket.grossYield = round2(bucket.grossYield + amtInInvCur);
      if (tx.account_id) {
        bucket.paidToAccounts = round2(bucket.paidToAccounts + amtInInvCur);
      }
    } else if (
      tx.tx_type === "investment_expense" ||
      tx.tx_type === "investment_loss"
    ) {
      bucket.expensesAndLosses = round2(bucket.expensesAndLosses + amtInInvCur);
    } else if (tx.tx_type === "investment_buy") {
      bucket.contributions = round2(bucket.contributions + amtInInvCur);
    } else if (tx.tx_type === "investment_sell") {
      bucket.withdrawals = round2(bucket.withdrawals + amtInInvCur);
    }
  }

  const monthlyHistory: FinanceInvestmentMonthlyPoint[] = months.map((ym) => {
    const b = bucketByMonth.get(ym)!;
    return {
      ...b,
      netCashflow: round2(b.grossYield - b.expensesAndLosses),
    };
  });

  const currentMonthPoint = monthlyHistory[monthlyHistory.length - 1] ?? {
    month: selectedMonth,
    label: shortMonthLabel(selectedMonth),
    grossYield: 0,
    expensesAndLosses: 0,
    netCashflow: 0,
    paidToAccounts: 0,
    contributions: 0,
    withdrawals: 0,
  };

  // Determine how many months in this 6-month window the investment has been active
  const createdYm =
    investment.created_at && /^\d{4}-\d{2}/.test(investment.created_at)
      ? investment.created_at.slice(0, 7)
      : null;
  let activeStartYm: string | null = null;
  if (earliestTxMonth && createdYm) {
    activeStartYm = earliestTxMonth < createdYm ? earliestTxMonth : createdYm;
  } else {
    activeStartYm = earliestTxMonth ?? createdYm;
  }

  const hasAnyYieldOrExpense = monthlyHistory.some(
    (p) => p.grossYield > 0 || p.expensesAndLosses > 0
  );
  const relevantMonths = activeStartYm
    ? monthlyHistory.filter((p) => p.month >= activeStartYm)
    : monthlyHistory;
  const activeMonthsCount = hasAnyYieldOrExpense
    ? Math.max(1, relevantMonths.length)
    : 0;

  const totalWindowNet = relevantMonths.reduce((sum, p) => sum + p.netCashflow, 0);
  const avgMonthlyNet =
    activeMonthsCount > 0 ? round2(totalWindowNet / activeMonthsCount) : 0;

  const toBase = (val: number) => {
    const sign = val < 0 ? -1 : 1;
    const conv = convertToBaseCurrency(
      Math.abs(val),
      investment.currency,
      baseCurrency,
      fxRates
    ).amountInBase;
    return round2(conv * sign);
  };

  const monthGrossYieldInBase = toBase(currentMonthPoint.grossYield);
  const monthNetCashflowInBase = toBase(currentMonthPoint.netCashflow);
  const monthPaidToAccountsInBase = toBase(currentMonthPoint.paidToAccounts);
  const avgMonthlyNetInBase = toBase(avgMonthlyNet);

  const expectedMonthly =
    typeof investment.expected_monthly_yield === "number" &&
    Number.isFinite(investment.expected_monthly_yield) &&
    investment.expected_monthly_yield >= 0
      ? round2(investment.expected_monthly_yield)
      : null;
  const expectedMonthlyYieldInBase =
    expectedMonthly !== null ? toBase(expectedMonthly) : null;

  const effectiveMonthlyPace =
    avgMonthlyNet > 0
      ? avgMonthlyNet
      : expectedMonthly !== null && expectedMonthly > 0
        ? expectedMonthly
        : 0;

  const remainingToPayback = round2(
    Math.max(
      0,
      investment.invested_capital - Math.max(0, investment.operatingCashflowNet)
    )
  );
  const remainingToPaybackInBase = toBase(remainingToPayback);

  const estimatedPaybackMonths =
    investment.invested_capital <= 0
      ? null
      : remainingToPayback <= 0
        ? 0
        : effectiveMonthlyPace > 0
          ? Math.round((remainingToPayback / effectiveMonthlyPace) * 10) / 10
          : null;

  const monthlyYieldOnCostPct =
    investment.invested_capital > 0 && effectiveMonthlyPace > 0
      ? Math.round((effectiveMonthlyPace / investment.invested_capital) * 1000) / 10
      : null;

  return {
    ...investment,
    monthGrossYield: currentMonthPoint.grossYield,
    monthExpensesAndLosses: currentMonthPoint.expensesAndLosses,
    monthNetCashflow: currentMonthPoint.netCashflow,
    monthPaidToAccounts: currentMonthPoint.paidToAccounts,
    monthGrossYieldInBase,
    monthNetCashflowInBase,
    monthPaidToAccountsInBase,
    avgMonthlyNet,
    avgMonthlyNetInBase,
    activeMonthsCount,
    expectedMonthlyYieldInBase,
    remainingToPayback,
    remainingToPaybackInBase,
    estimatedPaybackMonths,
    monthlyYieldOnCostPct,
    monthlyHistory,
  };
}

export interface PortfolioMonthlyCashflowSummary {
  portfolioMonthNetCashflowInBase: number;
  portfolioMonthPaidToAccountsInBase: number;
  portfolioAvgMonthlyCashflowInBase: number;
  portfolioExpectedMonthlyCashflowInBase: number;
  portfolioCumulativeCashflowNetInBase: number;
}

export function computePortfolioMonthlyCashflowSummary(
  investments: ReadonlyArray<FinanceInvestmentWithMetrics>
): PortfolioMonthlyCashflowSummary {
  let portfolioMonthNetCashflowInBase = 0;
  let portfolioMonthPaidToAccountsInBase = 0;
  let portfolioAvgMonthlyCashflowInBase = 0;
  let portfolioExpectedMonthlyCashflowInBase = 0;
  let portfolioCumulativeCashflowNetInBase = 0;

  for (const inv of investments) {
    portfolioMonthNetCashflowInBase += inv.monthNetCashflowInBase;
    portfolioMonthPaidToAccountsInBase += inv.monthPaidToAccountsInBase;
    portfolioAvgMonthlyCashflowInBase += inv.avgMonthlyNetInBase;
    if (inv.expectedMonthlyYieldInBase !== null) {
      portfolioExpectedMonthlyCashflowInBase += inv.expectedMonthlyYieldInBase;
    }
    portfolioCumulativeCashflowNetInBase += inv.operatingCashflowNetInBase;
  }

  return {
    portfolioMonthNetCashflowInBase: round2(portfolioMonthNetCashflowInBase),
    portfolioMonthPaidToAccountsInBase: round2(portfolioMonthPaidToAccountsInBase),
    portfolioAvgMonthlyCashflowInBase: round2(portfolioAvgMonthlyCashflowInBase),
    portfolioExpectedMonthlyCashflowInBase: round2(
      portfolioExpectedMonthlyCashflowInBase
    ),
    portfolioCumulativeCashflowNetInBase: round2(portfolioCumulativeCashflowNetInBase),
  };
}
