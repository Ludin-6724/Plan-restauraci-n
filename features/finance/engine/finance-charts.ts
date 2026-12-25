import type {
  FinanceMonthlyCashflowPoint,
  FinanceTxType,
} from "../types";
import { round2, shiftYearMonth } from "./billing-cycle";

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

export interface CashflowTrendTxRow {
  tx_date: string;
  tx_type: FinanceTxType | string;
  amount_in_base: number;
  account_id: string | null;
}

export function getTrendWindowStartDate(endMonthYm: string, monthsCount = 6): string {
  const m = /^(\d{4})-(\d{2})$/.exec(endMonthYm);
  const year = m ? Number(m[1]) : new Date().getUTCFullYear();
  const month = m ? Number(m[2]) : new Date().getUTCMonth() + 1;
  const start = shiftYearMonth(year, month, -(Math.max(1, monthsCount) - 1));
  return `${start.year}-${String(start.month).padStart(2, "0")}-01`;
}

/**
 * Pure deterministic N-month cashflow series builder ending at `endMonth`.
 * Produces zero-filled months in chronological order so charts always render
 * an unbroken timeline across year boundaries.
 */
export function buildMonthlyCashflowSeries(params: {
  endMonth: string; // YYYY-MM
  transactions: CashflowTrendTxRow[];
  monthsCount?: number;
}): FinanceMonthlyCashflowPoint[] {
  const count = Math.max(1, Math.min(12, params.monthsCount ?? 6));
  const m = /^(\d{4})-(\d{2})$/.exec(params.endMonth);
  const endYear = m ? Number(m[1]) : new Date().getUTCFullYear();
  const endMon = m ? Number(m[2]) : new Date().getUTCMonth() + 1;

  const bucketByMonth = new Map<string, FinanceMonthlyCashflowPoint>();
  const orderedMonths: string[] = [];

  for (let offset = -(count - 1); offset <= 0; offset++) {
    const shifted = shiftYearMonth(endYear, endMon, offset);
    const key = `${shifted.year}-${String(shifted.month).padStart(2, "0")}`;
    const shortLabel = SPANISH_SHORT_MONTHS[shifted.month - 1] ?? key.slice(5, 7);
    orderedMonths.push(key);
    bucketByMonth.set(key, {
      month: key,
      label: shortLabel,
      incomeInBase: 0,
      expenseInBase: 0,
      debtPaymentsInBase: 0,
      netInBase: 0,
    });
  }

  for (const tx of params.transactions) {
    const ym = String(tx.tx_date ?? "").slice(0, 7);
    const bucket = bucketByMonth.get(ym);
    if (!bucket) continue;
    const amt = Number(tx.amount_in_base) || 0;
    if (amt <= 0) continue;

    if (tx.tx_type === "income" || tx.tx_type === "investment_yield") {
      bucket.incomeInBase = round2(bucket.incomeInBase + amt);
    } else if (
      tx.tx_type === "expense" ||
      (tx.tx_type === "investment_expense" && Boolean(tx.account_id))
    ) {
      bucket.expenseInBase = round2(bucket.expenseInBase + amt);
    } else if (tx.tx_type === "card_payment" || tx.tx_type === "debt_payment") {
      bucket.debtPaymentsInBase = round2(bucket.debtPaymentsInBase + amt);
    }
  }

  return orderedMonths.map((ym) => {
    const b = bucketByMonth.get(ym)!;
    return {
      ...b,
      netInBase: round2(b.incomeInBase - b.expenseInBase),
    };
  });
}

export interface BalanceCompositionBreakdown {
  totalAssetsInBase: number;
  liquidAssetsInBase: number;
  investmentsInBase: number;
  totalLiabilitiesInBase: number;
  cardDebtInBase: number;
  generalDebtInBase: number;
  netWorthInBase: number;
  liquidShareOfAssetsPct: number;
  investmentsShareOfAssetsPct: number;
  cardsShareOfDebtPct: number;
  generalShareOfDebtPct: number;
  assetsBarPct: number;
  liabilitiesBarPct: number;
}

/**
 * Pure wealth composition calculator for Asset vs. Liability visual comparison bars.
 */
export function buildBalanceComposition(params: {
  liquidAssetsInBase: number;
  totalInvestmentsValueInBase: number;
  openTradingPremiumInBase?: number;
  totalCardDebtInBase: number;
  totalGeneralDebtInBase: number;
}): BalanceCompositionBreakdown {
  const liquid = round2(Math.max(0, Number(params.liquidAssetsInBase) || 0));
  const investments = round2(
    Math.max(
      0,
      (Number(params.totalInvestmentsValueInBase) || 0) +
        (Number(params.openTradingPremiumInBase) || 0)
    )
  );
  const totalAssets = round2(liquid + investments);

  const cards = round2(Math.max(0, Number(params.totalCardDebtInBase) || 0));
  const general = round2(Math.max(0, Number(params.totalGeneralDebtInBase) || 0));
  const totalLiabilities = round2(cards + general);

  const scaleMax = Math.max(totalAssets, totalLiabilities, 1);

  return {
    totalAssetsInBase: totalAssets,
    liquidAssetsInBase: liquid,
    investmentsInBase: investments,
    totalLiabilitiesInBase: totalLiabilities,
    cardDebtInBase: cards,
    generalDebtInBase: general,
    netWorthInBase: round2(totalAssets - totalLiabilities),
    liquidShareOfAssetsPct:
      totalAssets > 0 ? Math.round((liquid / totalAssets) * 1000) / 10 : 0,
    investmentsShareOfAssetsPct:
      totalAssets > 0 ? Math.round((investments / totalAssets) * 1000) / 10 : 0,
    cardsShareOfDebtPct:
      totalLiabilities > 0 ? Math.round((cards / totalLiabilities) * 1000) / 10 : 0,
    generalShareOfDebtPct:
      totalLiabilities > 0 ? Math.round((general / totalLiabilities) * 1000) / 10 : 0,
    assetsBarPct:
      totalAssets > 0 ? Math.max(4, Math.round((totalAssets / scaleMax) * 100)) : 0,
    liabilitiesBarPct:
      totalLiabilities > 0
        ? Math.max(4, Math.round((totalLiabilities / scaleMax) * 100))
        : 0,
  };
}
