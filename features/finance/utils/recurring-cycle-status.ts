import type {
  FinanceRecurringFrequency,
  FinanceRecurringPaymentRecord,
  FinanceRecurringWithMetrics,
  FinanceTransaction,
} from "../types";

export type RecurringCycleState =
  | "overdue"
  | "due_soon"
  | "upcoming"
  | "paid_current"
  | "paused";

export interface RecurringCycleClassification {
  state: RecurringCycleState;
  isPaidInSelectedMonth: boolean;
  latestPayment: FinanceRecurringPaymentRecord | null;
  latestPaidDate: string | null;
  latestPaidAmount: number | null;
  latestPaidCurrency: string;
}

export interface RecurringPayablesSummary {
  totalActiveCount: number;
  pausedCount: number;
  paidCount: number;
  pendingCount: number;
  overdueCount: number;
  dueSoonCount: number;
  variablePendingCount: number;
  paidThisMonthInBase: number;
  pendingNext30dInBase: number;
  monthlyFixedInBase: number;
  completionPct: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function parseYmdToUtcMs(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return null;
  }
  return Date.UTC(year, month - 1, day);
}

export function diffDaysYmdSafe(fromYmd: string, toYmd: string): number | null {
  const a = parseYmdToUtcMs(fromYmd);
  const b = parseYmdToUtcMs(toYmd);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86_400_000);
}

function cycleLookbackDays(frequency: FinanceRecurringFrequency): number {
  switch (frequency) {
    case "weekly":
      return 5;
    case "biweekly":
      return 10;
    case "monthly":
      return 25;
    case "quarterly":
      return 80;
    case "yearly":
      return 340;
    default:
      return 25;
  }
}

export function shouldAdvanceDueDateOnLink(
  txDateYmd: string,
  nextDueDateYmd: string,
  frequency: FinanceRecurringFrequency
): boolean {
  const daysFromTxToDue = diffDaysYmdSafe(txDateYmd, nextDueDateYmd);
  if (daysFromTxToDue === null) return true;
  if (frequency === "weekly") return daysFromTxToDue <= 3;
  if (frequency === "biweekly") return daysFromTxToDue <= 6;
  return daysFromTxToDue <= 10;
}

export function classifyRecurringCycleStatus(
  item: FinanceRecurringWithMetrics,
  ctx: { today: string; month: string }
): RecurringCycleClassification {
  const recentPayments = item.recentPayments ?? [];
  const latestPayment = recentPayments[0] ?? null;

  const latestPaidDate =
    latestPayment?.tx_date && item.last_paid_date
      ? latestPayment.tx_date >= item.last_paid_date
        ? latestPayment.tx_date
        : item.last_paid_date
      : latestPayment?.tx_date ?? item.last_paid_date ?? null;

  const useLinkedAmount =
    latestPayment !== null &&
    (!item.last_paid_date || latestPayment.tx_date >= item.last_paid_date);

  const latestPaidAmount = useLinkedAmount
    ? latestPayment.amount
    : item.last_paid_amount ?? latestPayment?.amount ?? null;

  const latestPaidCurrency = useLinkedAmount
    ? latestPayment.currency
    : item.currency;

  const hasLinkedInSelectedMonth = recentPayments.some((p) =>
    p.tx_date.startsWith(ctx.month)
  );
  const hasLastPaidInSelectedMonth = Boolean(
    item.last_paid_date && item.last_paid_date.startsWith(ctx.month)
  );
  const isPaidInSelectedMonth =
    hasLinkedInSelectedMonth || hasLastPaidInSelectedMonth;

  if (item.status === "paused") {
    return {
      state: "paused",
      isPaidInSelectedMonth,
      latestPayment,
      latestPaidDate,
      latestPaidAmount,
      latestPaidCurrency,
    };
  }

  const currentMonth = ctx.today.slice(0, 7);
  const viewingPastMonth = ctx.month < currentMonth;

  if (viewingPastMonth && isPaidInSelectedMonth) {
    return {
      state: "paid_current",
      isPaidInSelectedMonth,
      latestPayment,
      latestPaidDate,
      latestPaidAmount,
      latestPaidCurrency,
    };
  }

  if (item.daysUntilDue < 0) {
    return {
      state: "overdue",
      isPaidInSelectedMonth,
      latestPayment,
      latestPaidDate,
      latestPaidAmount,
      latestPaidCurrency,
    };
  }

  if (item.daysUntilDue <= 7) {
    return {
      state: "due_soon",
      isPaidInSelectedMonth,
      latestPayment,
      latestPaidDate,
      latestPaidAmount,
      latestPaidCurrency,
    };
  }

  const daysSinceLatestPaid = latestPaidDate
    ? diffDaysYmdSafe(latestPaidDate, ctx.today)
    : null;
  const paidWithinCycle =
    isPaidInSelectedMonth ||
    (daysSinceLatestPaid !== null &&
      daysSinceLatestPaid >= 0 &&
      daysSinceLatestPaid <= cycleLookbackDays(item.frequency));

  return {
    state: paidWithinCycle ? "paid_current" : "upcoming",
    isPaidInSelectedMonth,
    latestPayment,
    latestPaidDate,
    latestPaidAmount,
    latestPaidCurrency,
  };
}

export function summarizeRecurringPayables(
  items: FinanceRecurringWithMetrics[],
  ctx: { today: string; month: string }
): RecurringPayablesSummary {
  let totalActiveCount = 0;
  let pausedCount = 0;
  let paidCount = 0;
  let pendingCount = 0;
  let overdueCount = 0;
  let dueSoonCount = 0;
  let variablePendingCount = 0;
  let paidThisMonthInBase = 0;
  let pendingNext30dInBase = 0;
  let monthlyFixedInBase = 0;

  for (const item of items) {
    const info = classifyRecurringCycleStatus(item, ctx);
    if (info.state === "paused") {
      pausedCount += 1;
      continue;
    }

    totalActiveCount += 1;
    const isVar = item.isVariable || item.amount_mode === "variable";
    if (!isVar) {
      monthlyFixedInBase += item.monthlyNormalizedInBase;
    }

    // Exact sum of payments logged in the selected month
    const monthLinked = (item.recentPayments ?? []).filter((p) =>
      p.tx_date.startsWith(ctx.month)
    );
    if (monthLinked.length > 0) {
      for (const p of monthLinked) {
        paidThisMonthInBase += p.amount_in_base;
      }
    } else if (
      item.last_paid_date &&
      item.last_paid_date.startsWith(ctx.month) &&
      item.amountInBase > 0
    ) {
      paidThisMonthInBase += item.amountInBase;
    }

    if (info.state === "paid_current") {
      paidCount += 1;
    } else {
      pendingCount += 1;
      if (info.state === "overdue") overdueCount += 1;
      if (info.state === "due_soon") dueSoonCount += 1;

      if (item.daysUntilDue <= 30) {
        if (isVar) {
          variablePendingCount += 1;
        } else {
          pendingNext30dInBase += item.amountInBase;
        }
      }
    }
  }

  const completionPct =
    totalActiveCount > 0
      ? Math.round((paidCount / totalActiveCount) * 100)
      : 0;

  return {
    totalActiveCount,
    pausedCount,
    paidCount,
    pendingCount,
    overdueCount,
    dueSoonCount,
    variablePendingCount,
    paidThisMonthInBase: round2(paidThisMonthInBase),
    pendingNext30dInBase: round2(pendingNext30dInBase),
    monthlyFixedInBase: round2(monthlyFixedInBase),
    completionPct,
  };
}

function normalizeMatchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function findUnlinkedMatchingTransaction(
  item: FinanceRecurringWithMetrics,
  transactions: FinanceTransaction[],
  month: string
): FinanceTransaction | null {
  const alreadyLinkedInMonth = (item.recentPayments ?? []).some((p) =>
    p.tx_date.startsWith(month)
  );
  if (alreadyLinkedInMonth) return null;

  const targetName = normalizeMatchText(item.name);
  if (targetName.length < 3) return null;

  const expectedTxType = item.kind === "income" ? "income" : "expense";
  const candidates = transactions
    .filter((tx) => {
      if (tx.recurring_item_id) return false;
      if (tx.tx_type !== expectedTxType) return false;
      if (!tx.tx_date.startsWith(month)) return false;

      const merchantNorm = normalizeMatchText(tx.merchant || "");
      const descNorm = normalizeMatchText(tx.description || "");

      if (merchantNorm && merchantNorm === targetName) return true;
      if (
        targetName.length >= 4 &&
        merchantNorm.length >= 4 &&
        (merchantNorm.includes(targetName) || targetName.includes(merchantNorm))
      ) {
        return true;
      }
      if (targetName.length >= 5 && descNorm.includes(targetName)) {
        return true;
      }
      return false;
    })
    .sort((a, b) => b.tx_date.localeCompare(a.tx_date));

  return candidates[0] ?? null;
}
