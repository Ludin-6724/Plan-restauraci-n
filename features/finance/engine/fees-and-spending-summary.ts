import {
  formatMoney,
  getFinanceCategoryLabel,
  type FinanceCategoryRow,
  type FinanceMonthlyCashflowPoint,
} from "../types";

export interface ExpenseSummaryTxInput {
  tx_date: string;
  amount_in_base: number;
  category_slug: string | null;
  merchant?: string | null;
  description?: string | null;
  tags?: string[] | null;
}

export interface FeeBreakdownBucket {
  totalInBase: number;
  recurrenteGatewayInBase: number;
  recurrenteGatewayCount: number;
  infileFelInBase: number;
  infileFelCount: number;
  satTaxesInBase: number;
  satTaxesCount: number;
  otherFeesInBase: number;
  otherFeesCount: number;
}

export interface YtdCategoryExpenseItem {
  slug: string;
  name: string;
  totalInBase: number;
  txCount: number;
}

export interface FeesAndSpendingSummary {
  currentMonth: string; // YYYY-MM
  year: string; // YYYY
  monthFees: FeeBreakdownBucket;
  ytdFees: FeeBreakdownBucket;
  ytdTotalExpensesInBase: number;
  ytdExpensesByCategory: YtdCategoryExpenseItem[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function emptyFeeBucket(): FeeBreakdownBucket {
  return {
    totalInBase: 0,
    recurrenteGatewayInBase: 0,
    recurrenteGatewayCount: 0,
    infileFelInBase: 0,
    infileFelCount: 0,
    satTaxesInBase: 0,
    satTaxesCount: 0,
    otherFeesInBase: 0,
    otherFeesCount: 0,
  };
}

/**
 * Classifies an `impuestos_comisiones` expense into Recurrente gateway fee,
 * INFILE FEL certification fee, Guatemala SAT tax payment, or other bank/fee charges.
 * Handles itemized rows (`fee_kind:gateway` / `fee_kind:fel`) as well as legacy
 * combined `"Recurrente Q13.25 + FEL INFILE Q0.25"` entries cleanly.
 */
export function accumulateFeeExpense(
  bucket: FeeBreakdownBucket,
  tx: ExpenseSummaryTxInput
): void {
  const amt = Math.max(0, Number(tx.amount_in_base) || 0);
  if (amt <= 0) return;

  const tags = (tx.tags ?? []).map((t) => String(t).toLowerCase());
  const merchant = (tx.merchant ?? "").toLowerCase();
  const desc = (tx.description ?? "").toLowerCase();
  const combinedText = `${merchant} ${desc}`;

  bucket.totalInBase = round2(bucket.totalInBase + amt);

  // 1) Explicit itemized tags take top priority
  if (tags.includes("fee_kind:gateway")) {
    bucket.recurrenteGatewayInBase = round2(bucket.recurrenteGatewayInBase + amt);
    bucket.recurrenteGatewayCount += 1;
    return;
  }
  if (tags.includes("fee_kind:fel")) {
    bucket.infileFelInBase = round2(bucket.infileFelInBase + amt);
    bucket.infileFelCount += 1;
    return;
  }

  // 2) Legacy combined Recurrente + FEL INFILE description (parse exact split if present)
  if (
    combinedText.includes("recurrente") &&
    (combinedText.includes("infile") || combinedText.includes("fel"))
  ) {
    const recMatch = /recurrente\s*q?\s*(\d+(?:\.\d{1,2})?)/i.exec(desc);
    const felMatch = /fel\s*infile\s*q?\s*(\d+(?:\.\d{1,2})?)/i.exec(desc);
    const recPart = recMatch ? Number(recMatch[1]) : 0;
    const felPart = felMatch ? Number(felMatch[1]) : 0;
    if (recPart > 0 && felPart > 0 && Math.abs(recPart + felPart - amt) <= 0.05) {
      bucket.recurrenteGatewayInBase = round2(
        bucket.recurrenteGatewayInBase + recPart
      );
      bucket.recurrenteGatewayCount += 1;
      bucket.infileFelInBase = round2(bucket.infileFelInBase + felPart);
      bucket.infileFelCount += 1;
      return;
    }
  }

  // 3) INFILE / FEL certification fees (including manual arqueo FEL entries)
  if (
    tags.includes("infile") ||
    tags.includes("fel") ||
    tags.includes("certificador") ||
    merchant.includes("infile") ||
    merchant.includes("fel")
  ) {
    bucket.infileFelInBase = round2(bucket.infileFelInBase + amt);
    bucket.infileFelCount += 1;
    return;
  }

  // 4) Recurrente gateway fees
  if (
    tags.includes("recurrente") ||
    tags.includes("pasarela") ||
    merchant.includes("recurrente")
  ) {
    bucket.recurrenteGatewayInBase = round2(bucket.recurrenteGatewayInBase + amt);
    bucket.recurrenteGatewayCount += 1;
    return;
  }

  // 5) Guatemala SAT tax declarations / payments
  if (
    tags.includes("sat") ||
    tags.includes("declaracion") ||
    merchant.includes("sat") ||
    desc.includes("declaraguate") ||
    desc.includes("pequeño contribuyente") ||
    desc.includes("pequeno contribuyente")
  ) {
    bucket.satTaxesInBase = round2(bucket.satTaxesInBase + amt);
    bucket.satTaxesCount += 1;
    return;
  }

  // 6) Other bank fees / taxes
  bucket.otherFeesInBase = round2(bucket.otherFeesInBase + amt);
  bucket.otherFeesCount += 1;
}

/**
 * Pure deterministic aggregator for commissions, taxes, and YTD category spending
 * so Colibrí answers questions like "¿cuánto he gastado en comisiones y demás?"
 * with cent-accurate math for both current month and full calendar year.
 */
export function buildFeesAndSpendingSummary(params: {
  ytdExpenses: ReadonlyArray<ExpenseSummaryTxInput>;
  currentMonth: string; // YYYY-MM
  categories: ReadonlyArray<FinanceCategoryRow>;
}): FeesAndSpendingSummary {
  const { ytdExpenses, currentMonth, categories } = params;
  const year = currentMonth.slice(0, 4);
  const monthFees = emptyFeeBucket();
  const ytdFees = emptyFeeBucket();

  const catTotals = new Map<string, { total: number; count: number }>();
  let ytdTotalExpensesInBase = 0;

  for (const tx of ytdExpenses) {
    const amt = Math.max(0, Number(tx.amount_in_base) || 0);
    if (amt <= 0) continue;

    const txMonth = (tx.tx_date || "").slice(0, 7);
    const slug = (tx.category_slug || "otros_gastos").trim() || "otros_gastos";
    ytdTotalExpensesInBase = round2(ytdTotalExpensesInBase + amt);

    const prev = catTotals.get(slug) ?? { total: 0, count: 0 };
    catTotals.set(slug, {
      total: round2(prev.total + amt),
      count: prev.count + 1,
    });

    const isFeeOrTax =
      slug === "impuestos_comisiones" ||
      (tx.tags ?? []).some((t) => {
        const l = String(t).toLowerCase();
        return (
          l.startsWith("fee_event:") ||
          l === "comision" ||
          l === "infile" ||
          l === "fel" ||
          l === "sat"
        );
      });

    if (isFeeOrTax) {
      accumulateFeeExpense(ytdFees, tx);
      if (txMonth === currentMonth) {
        accumulateFeeExpense(monthFees, tx);
      }
    }
  }

  const ytdExpensesByCategory: YtdCategoryExpenseItem[] = Array.from(
    catTotals.entries()
  )
    .map(([slug, agg]) => ({
      slug,
      name: getFinanceCategoryLabel(slug, [...categories]),
      totalInBase: agg.total,
      txCount: agg.count,
    }))
    .sort((a, b) => b.totalInBase - a.totalInBase);

  return {
    currentMonth,
    year,
    monthFees,
    ytdFees,
    ytdTotalExpensesInBase,
    ytdExpensesByCategory,
  };
}

function formatFeeBucketParts(bucket: FeeBreakdownBucket, baseCur: string): string {
  const parts: string[] = [];
  if (bucket.recurrenteGatewayInBase > 0) {
    parts.push(
      `Recurrente_pasarela=${formatMoney(bucket.recurrenteGatewayInBase, baseCur)} (${bucket.recurrenteGatewayCount})`
    );
  }
  if (bucket.infileFelInBase > 0) {
    parts.push(
      `FEL_INFILE=${formatMoney(bucket.infileFelInBase, baseCur)} (${bucket.infileFelCount})`
    );
  }
  if (bucket.satTaxesInBase > 0) {
    parts.push(
      `Impuestos_SAT=${formatMoney(bucket.satTaxesInBase, baseCur)} (${bucket.satTaxesCount})`
    );
  }
  if (bucket.otherFeesInBase > 0) {
    parts.push(
      `Otras_comisiones_banco=${formatMoney(bucket.otherFeesInBase, baseCur)} (${bucket.otherFeesCount})`
    );
  }
  return parts.length > 0 ? parts.join(", ") : "sin cargos";
}

export function formatFeesAndSpendingContextLines(params: {
  summary: FeesAndSpendingSummary;
  baseCur: string;
  monthlyCashflow?: ReadonlyArray<FinanceMonthlyCashflowPoint>;
  compact?: boolean;
}): string[] {
  const { summary, baseCur, monthlyCashflow = [], compact = false } = params;
  const lines: string[] = [];

  lines.push(
    `FINANCE_FEES_AND_TAXES (mes=${summary.currentMonth} | año=${summary.year}): mes_actual=${formatMoney(summary.monthFees.totalInBase, baseCur)} [${formatFeeBucketParts(summary.monthFees, baseCur)}] | acumulado_año=${formatMoney(summary.ytdFees.totalInBase, baseCur)} [${formatFeeBucketParts(summary.ytdFees, baseCur)}]`
  );

  if (summary.ytdExpensesByCategory.length > 0) {
    const cap = compact ? 6 : 12;
    const catList = summary.ytdExpensesByCategory
      .slice(0, cap)
      .map(
        (c) =>
          `${c.name}=${formatMoney(c.totalInBase, baseCur)} (${c.txCount} mov)`
      )
      .join(" | ");
    lines.push(
      `FINANCE_YTD_EXPENSES_BY_CATEGORY (${summary.year}, total=${formatMoney(summary.ytdTotalExpensesInBase, baseCur)}): ${catList}`
    );
  }

  if (monthlyCashflow.length > 0 && !compact) {
    const trend = monthlyCashflow
      .map(
        (m) =>
          `${m.month}: gastos=${formatMoney(m.expenseInBase, baseCur)}, ingresos=${formatMoney(m.incomeInBase, baseCur)}`
      )
      .join(" | ");
    lines.push(`FINANCE_6M_CASHFLOW_HISTORY: ${trend}`);
  }

  return lines;
}
