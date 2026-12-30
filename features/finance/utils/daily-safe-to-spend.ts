import {
  getFinanceCategoryLabel,
  type FinanceCategoryAggregate,
  type FinanceCategoryRow,
  type FinanceTransaction,
} from "../types";
import { round2 } from "../engine/billing-cycle";

export interface DailySafeToSpendSnapshot {
  isCurrentMonth: boolean;
  daysInMonth: number;
  daysRemainingInclusive: number;
  spentTodayInBase: number;
  todayTxCount: number;
  /** Daily budget derived from projected free liquidity ÷ remaining days in month. */
  dailyAllowanceInBase: number;
  /** Remaining allowance for today (`dailyAllowanceInBase - spentTodayInBase`). */
  remainingTodayInBase: number;
  status:
    | "comfortable"
    | "tight"
    | "over"
    | "zero_balance"
    | "negative_liquidity";
}

export interface CategoryBudgetProgressItem {
  slug: string;
  name: string;
  monthlyBudget: number;
  spentInBase: number;
  remainingInBase: number;
  pct: number;
  status: "ok" | "warning" | "exceeded";
  txCount: number;
  prevMonthInBase: number | null;
  momDeltaPct: number | null;
}

export interface CategoryMomComparison {
  slug: string;
  name: string;
  currentInBase: number;
  previousInBase: number;
  deltaInBase: number;
  deltaPct: number;
}

export interface FrequentExpenseShortcut {
  key: string;
  label: string;
  merchant: string;
  categorySlug: string;
  amount: number;
  currency: string;
  accountId: string | null;
  count: number;
}

function getDaysInYearMonth(ym: string): number {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return 30;
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * Pure deterministic "Cuánto puedo gastar HOY" (Daily Safe-to-Spend) calculator.
 * Uses already-fetched monthly `overview` fields — zero extra network calls.
 */
export function computeDailySafeToSpend(params: {
  month: string; // YYYY-MM
  today: string; // YYYY-MM-DD
  projectedFreeLiquidityInBase: number;
  transactions: FinanceTransaction[];
}): DailySafeToSpendSnapshot {
  const { month, today, projectedFreeLiquidityInBase, transactions } = params;
  const daysInMonth = getDaysInYearMonth(month);
  const isCurrentMonth = today.slice(0, 7) === month;
  const dayOfMonth = isCurrentMonth
    ? Math.max(1, Math.min(daysInMonth, Number(today.slice(8, 10)) || 1))
    : 1;
  const daysRemainingInclusive = isCurrentMonth
    ? Math.max(1, daysInMonth - dayOfMonth + 1)
    : daysInMonth;

  let spentTodayInBase = 0;
  let todayTxCount = 0;
  if (isCurrentMonth) {
    for (const tx of transactions) {
      if (tx.tx_date !== today) continue;
      if (tx.tx_type === "expense" || (tx.tx_type === "investment_expense" && tx.account_id)) {
        spentTodayInBase += Number(tx.amount_in_base || 0);
        todayTxCount += 1;
      }
    }
  }
  spentTodayInBase = round2(spentTodayInBase);

  if (projectedFreeLiquidityInBase < 0) {
    return {
      isCurrentMonth,
      daysInMonth,
      daysRemainingInclusive,
      spentTodayInBase,
      todayTxCount,
      dailyAllowanceInBase: 0,
      remainingTodayInBase: round2(-spentTodayInBase),
      status: "negative_liquidity",
    };
  }

  if (projectedFreeLiquidityInBase === 0) {
    return {
      isCurrentMonth,
      daysInMonth,
      daysRemainingInclusive,
      spentTodayInBase,
      todayTxCount,
      dailyAllowanceInBase: 0,
      remainingTodayInBase: 0,
      status: "zero_balance",
    };
  }

  // Add back today's spending so the daily allowance represents today's starting cap
  const startOfDayFreeLiquidity = projectedFreeLiquidityInBase + spentTodayInBase;
  const dailyAllowanceInBase = round2(
    Math.max(0, startOfDayFreeLiquidity / daysRemainingInclusive)
  );
  const remainingTodayInBase = round2(dailyAllowanceInBase - spentTodayInBase);

  let status: DailySafeToSpendSnapshot["status"] = "comfortable";
  if (remainingTodayInBase < 0) {
    status = "over";
  } else if (
    dailyAllowanceInBase > 0 &&
    remainingTodayInBase / dailyAllowanceInBase <= 0.25
  ) {
    status = "tight";
  }

  return {
    isCurrentMonth,
    daysInMonth,
    daysRemainingInclusive,
    spentTodayInBase,
    todayTxCount,
    dailyAllowanceInBase,
    remainingTodayInBase,
    status,
  };
}

/**
 * Merges configured monthly category budgets with actual monthly expenses and
 * previous-month spending to power budget progress bars and 80%/100% alerts.
 */
export function computeCategoryBudgetProgress(params: {
  categories: FinanceCategoryRow[];
  expensesByCategory: FinanceCategoryAggregate[];
  previousMonthExpenseByCategory?: Record<string, number>;
}): CategoryBudgetProgressItem[] {
  const spentBySlug = new Map<string, FinanceCategoryAggregate>(
    params.expensesByCategory.map((e) => [e.slug, e])
  );
  const prevMap = params.previousMonthExpenseByCategory ?? {};

  const items: CategoryBudgetProgressItem[] = [];
  for (const cat of params.categories) {
    if (cat.kind !== "expense" || cat.is_archived) continue;
    if (cat.monthly_budget === null || cat.monthly_budget <= 0) continue;

    const spentRow = spentBySlug.get(cat.slug);
    const spentInBase = round2(spentRow?.totalInBase ?? 0);
    const monthlyBudget = round2(cat.monthly_budget);
    const remainingInBase = round2(monthlyBudget - spentInBase);
    const pct = Math.round((spentInBase / monthlyBudget) * 1000) / 10;

    let status: CategoryBudgetProgressItem["status"] = "ok";
    if (spentInBase > monthlyBudget) status = "exceeded";
    else if (pct >= 80) status = "warning";

    const prevRaw = prevMap[cat.slug];
    const prevMonthInBase =
      typeof prevRaw === "number" && Number.isFinite(prevRaw) && prevRaw > 0
        ? round2(prevRaw)
        : null;
    const momDeltaPct =
      prevMonthInBase && prevMonthInBase > 0
        ? Math.round(((spentInBase - prevMonthInBase) / prevMonthInBase) * 100)
        : null;

    items.push({
      slug: cat.slug,
      name: cat.name || getFinanceCategoryLabel(cat.slug, params.categories),
      monthlyBudget,
      spentInBase,
      remainingInBase,
      pct,
      status,
      txCount: spentRow?.txCount ?? 0,
      prevMonthInBase,
      momDeltaPct,
    });
  }

  return items.sort((a, b) => b.pct - a.pct);
}

/**
 * Builds top month-over-month category insights (e.g. "Comida -14% vs. mes pasado").
 */
export function computeCategoryMomComparisons(params: {
  expensesByCategory: FinanceCategoryAggregate[];
  previousMonthExpenseByCategory?: Record<string, number>;
  limit?: number;
}): CategoryMomComparison[] {
  const prevMap = params.previousMonthExpenseByCategory ?? {};
  const out: CategoryMomComparison[] = [];

  for (const cur of params.expensesByCategory) {
    const prev = prevMap[cur.slug];
    if (typeof prev !== "number" || !Number.isFinite(prev) || prev < 20) continue;
    const deltaInBase = round2(cur.totalInBase - prev);
    const deltaPct = Math.round((deltaInBase / prev) * 100);
    if (Math.abs(deltaPct) < 5) continue;
    out.push({
      slug: cur.slug,
      name: cur.name,
      currentInBase: round2(cur.totalInBase),
      previousInBase: round2(prev),
      deltaInBase,
      deltaPct,
    });
  }

  return out
    .sort((a, b) => Math.abs(b.deltaInBase) - Math.abs(a.deltaInBase))
    .slice(0, params.limit ?? 3);
}

/**
 * Extracts up to N most repeated recent expenses for 1-tap zero-AI quick capture shortcuts.
 */
export function computeFrequentExpenseShortcuts(
  transactions: FinanceTransaction[],
  limit = 4
): FrequentExpenseShortcut[] {
  const groups = new Map<
    string,
    {
      merchant: string;
      categorySlug: string;
      currency: string;
      accountId: string | null;
      latestAmount: number;
      latestDate: string;
      count: number;
    }
  >();

  for (const tx of transactions) {
    if (tx.tx_type !== "expense") continue;
    const rawLabel = (tx.merchant || tx.description || "").trim();
    if (!rawLabel || rawLabel.length < 2) continue;
    const normKey = `${rawLabel.toLowerCase().slice(0, 40)}|${tx.category_slug}|${tx.currency}`;
    const existing = groups.get(normKey);
    if (!existing) {
      groups.set(normKey, {
        merchant: rawLabel.slice(0, 60),
        categorySlug: tx.category_slug,
        currency: tx.currency,
        accountId: tx.account_id,
        latestAmount: tx.amount,
        latestDate: tx.tx_date,
        count: 1,
      });
    } else {
      existing.count += 1;
      if (tx.tx_date >= existing.latestDate) {
        existing.latestAmount = tx.amount;
        existing.latestDate = tx.tx_date;
        existing.accountId = tx.account_id ?? existing.accountId;
      }
    }
  }

  return [...groups.entries()]
    .filter(([, g]) => g.count >= 2)
    .sort((a, b) => {
      if (b[1].count !== a[1].count) return b[1].count - a[1].count;
      return b[1].latestDate.localeCompare(a[1].latestDate);
    })
    .slice(0, limit)
    .map(([key, g]) => ({
      key,
      label: g.merchant,
      merchant: g.merchant,
      categorySlug: g.categorySlug,
      amount: round2(g.latestAmount),
      currency: g.currency,
      accountId: g.accountId,
      count: g.count,
    }));
}
