import type { FinanceAccountWithCycle } from "../types";

export type LiquidAccountFilter =
  | "all"
  | "favorites"
  | "checking"
  | "savings"
  | "cash";

export type LiquidAccountSort = "favorites" | "balance_desc" | "name_asc";

export type CreditCardSort =
  | "favorites"
  | "due_soon"
  | "debt_desc"
  | "available_asc";

export interface LiquidTypeBucketSummary {
  count: number;
  totalInBase: number;
}

export interface LiquidCategorySummary {
  checking: LiquidTypeBucketSummary;
  savings: LiquidTypeBucketSummary;
  cash: LiquidTypeBucketSummary;
  favoritesCount: number;
  totalCount: number;
  totalInBase: number;
}

export function isLiquidAccountType(type: FinanceAccountWithCycle["account_type"]): boolean {
  return type === "checking" || type === "savings" || type === "cash";
}

export function summarizeLiquidAccountsByType(
  accounts: readonly FinanceAccountWithCycle[]
): LiquidCategorySummary {
  const checking: LiquidTypeBucketSummary = { count: 0, totalInBase: 0 };
  const savings: LiquidTypeBucketSummary = { count: 0, totalInBase: 0 };
  const cash: LiquidTypeBucketSummary = { count: 0, totalInBase: 0 };
  let favoritesCount = 0;
  let totalCount = 0;
  let totalInBase = 0;

  for (const acc of accounts) {
    if (!isLiquidAccountType(acc.account_type)) continue;
    const val = Number.isFinite(acc.balanceInBase) ? acc.balanceInBase : 0;
    totalCount += 1;
    totalInBase += val;
    if (Boolean(acc.is_favorite)) favoritesCount += 1;

    if (acc.account_type === "checking") {
      checking.count += 1;
      checking.totalInBase += val;
    } else if (acc.account_type === "savings") {
      savings.count += 1;
      savings.totalInBase += val;
    } else if (acc.account_type === "cash") {
      cash.count += 1;
      cash.totalInBase += val;
    }
  }

  return {
    checking: {
      count: checking.count,
      totalInBase: Math.round(checking.totalInBase * 100) / 100,
    },
    savings: {
      count: savings.count,
      totalInBase: Math.round(savings.totalInBase * 100) / 100,
    },
    cash: {
      count: cash.count,
      totalInBase: Math.round(cash.totalInBase * 100) / 100,
    },
    favoritesCount,
    totalCount,
    totalInBase: Math.round(totalInBase * 100) / 100,
  };
}

export function filterLiquidAccounts(
  accounts: readonly FinanceAccountWithCycle[],
  filter: LiquidAccountFilter
): FinanceAccountWithCycle[] {
  const liquid = accounts.filter((a) => isLiquidAccountType(a.account_type));
  if (filter === "all") return liquid;
  if (filter === "favorites") return liquid.filter((a) => Boolean(a.is_favorite));
  return liquid.filter((a) => a.account_type === filter);
}

function compareNamesEs(a: string, b: string): number {
  return a.localeCompare(b, "es", { sensitivity: "base" });
}

export function sortLiquidAccounts(
  accounts: readonly FinanceAccountWithCycle[],
  sort: LiquidAccountSort
): FinanceAccountWithCycle[] {
  const list = [...accounts];
  list.sort((a, b) => {
    if (sort === "name_asc") {
      return compareNamesEs(a.name, b.name);
    }
    if (sort === "balance_desc") {
      if (b.balanceInBase !== a.balanceInBase) {
        return b.balanceInBase - a.balanceInBase;
      }
      if (Boolean(a.is_favorite) !== Boolean(b.is_favorite)) return a.is_favorite ? -1 : 1;
      return compareNamesEs(a.name, b.name);
    }
    // "favorites" default: pinned favorites -> default -> explicit sort_order -> higher balance -> name
    if (Boolean(a.is_favorite) !== Boolean(b.is_favorite)) return a.is_favorite ? -1 : 1;
    if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
    const orderDiff = (a.sort_order ?? 0) - (b.sort_order ?? 0);
    if (orderDiff !== 0) return orderDiff;
    if (b.balanceInBase !== a.balanceInBase) {
      return b.balanceInBase - a.balanceInBase;
    }
    return compareNamesEs(a.name, b.name);
  });
  return list;
}

function dueUrgencyRank(card: FinanceAccountWithCycle): number {
  const cyc = card.cycle;
  if (!cyc || cyc.isPaidThisCycle || cyc.daysUntilDue === null) {
    return Number.POSITIVE_INFINITY;
  }
  return cyc.daysUntilDue;
}

function availableCreditRank(card: FinanceAccountWithCycle): number {
  const primaryAvail = card.available_credit;
  if (primaryAvail !== null && primaryAvail !== undefined) {
    return primaryAvail;
  }
  const util = card.cycle?.utilizationPct;
  if (util !== null && util !== undefined) {
    return 1000 - util * 10;
  }
  return Number.POSITIVE_INFINITY;
}

export function sortCreditCards(
  cards: readonly FinanceAccountWithCycle[],
  sort: CreditCardSort
): FinanceAccountWithCycle[] {
  const list = [...cards];
  list.sort((a, b) => {
    if (sort === "due_soon") {
      const dueDiff = dueUrgencyRank(a) - dueUrgencyRank(b);
      if (dueDiff !== 0) return dueDiff;
      if (Boolean(a.is_favorite) !== Boolean(b.is_favorite)) return a.is_favorite ? -1 : 1;
      if (b.balanceInBase !== a.balanceInBase) {
        return b.balanceInBase - a.balanceInBase;
      }
      return compareNamesEs(a.name, b.name);
    }
    if (sort === "debt_desc") {
      if (b.balanceInBase !== a.balanceInBase) {
        return b.balanceInBase - a.balanceInBase;
      }
      if (Boolean(a.is_favorite) !== Boolean(b.is_favorite)) return a.is_favorite ? -1 : 1;
      return compareNamesEs(a.name, b.name);
    }
    if (sort === "available_asc") {
      const availDiff = availableCreditRank(a) - availableCreditRank(b);
      if (availDiff !== 0) return availDiff;
      if (b.balanceInBase !== a.balanceInBase) {
        return b.balanceInBase - a.balanceInBase;
      }
      return compareNamesEs(a.name, b.name);
    }
    // "favorites" default
    if (Boolean(a.is_favorite) !== Boolean(b.is_favorite)) return a.is_favorite ? -1 : 1;
    if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
    const orderDiff = (a.sort_order ?? 0) - (b.sort_order ?? 0);
    if (orderDiff !== 0) return orderDiff;
    const dueDiff = dueUrgencyRank(a) - dueUrgencyRank(b);
    if (dueDiff !== 0) return dueDiff;
    if (b.balanceInBase !== a.balanceInBase) {
      return b.balanceInBase - a.balanceInBase;
    }
    return compareNamesEs(a.name, b.name);
  });
  return list;
}

/**
 * Selects the top liquid accounts to surface inside Home's "Capital actual" quick-access strip.
 * Prioritizes starred favorites, then default account, then highest balance.
 */
export function pickHomeQuickAccounts(
  liquidAccounts: readonly FinanceAccountWithCycle[],
  limit = 4
): FinanceAccountWithCycle[] {
  const onlyLiquid = liquidAccounts.filter((a) => isLiquidAccountType(a.account_type));
  return sortLiquidAccounts(onlyLiquid, "favorites").slice(0, Math.max(0, limit));
}
