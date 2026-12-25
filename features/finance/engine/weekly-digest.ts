import {
  formatMoney,
  type FinanceRecurringItem,
} from "../types";
import {
  convertToBaseCurrency,
  diffDaysYmd,
  round2,
} from "./billing-cycle";

const SPANISH_SHORT_WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"] as const;

export function getWeekdayFromYmd(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return 1;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export interface WeeklyRecurringDigest {
  title: string;
  body: string;
  itemCount: number;
  fixedCount: number;
  variableCount: number;
  fixedTotalInBase: number;
  actionUrl: string;
}

/**
 * Builds an idempotent start-of-week digest listing all active recurring charges
 * scheduled in the upcoming 7 days (daysUntil 0..6, inclusive).
 * Returns null if there are no recurring expenses due this week.
 */
export function buildWeeklyRecurringDigest(params: {
  localDate: string;
  recurringItems: FinanceRecurringItem[];
  baseCurrency: string;
  fxRates: Record<string, number>;
}): WeeklyRecurringDigest | null {
  const { localDate, recurringItems, baseCurrency, fxRates } = params;

  const dueThisWeek = recurringItems
    .filter((rec) => rec.status === "active" && rec.kind !== "income")
    .map((rec) => ({
      rec,
      daysUntil: diffDaysYmd(localDate, rec.next_due_date),
    }))
    .filter((entry) => entry.daysUntil >= 0 && entry.daysUntil <= 6)
    .sort((a, b) => a.daysUntil - b.daysUntil);

  if (dueThisWeek.length === 0) return null;

  let fixedTotalInBase = 0;
  let fixedCount = 0;
  let variableCount = 0;

  const summaryParts: string[] = [];
  for (const { rec } of dueThisWeek) {
    const dow = SPANISH_SHORT_WEEKDAYS[getWeekdayFromYmd(rec.next_due_date)] ?? "";
    const dayNum = Number(rec.next_due_date.slice(8, 10));
    const isVar = rec.amount_mode === "variable";

    if (isVar) {
      variableCount += 1;
      const ref = rec.last_paid_amount ?? rec.amount;
      const amtTag = ref && ref > 0 ? `~${formatMoney(ref, rec.currency)}` : "variable";
      summaryParts.push(`${dow} ${dayNum}: ${rec.name} (${amtTag})`);
    } else {
      fixedCount += 1;
      const amt = rec.amount ?? 0;
      if (amt > 0) {
        fixedTotalInBase += convertToBaseCurrency(
          amt,
          rec.currency,
          baseCurrency,
          fxRates
        ).amountInBase;
      }
      summaryParts.push(`${dow} ${dayNum}: ${rec.name} ${formatMoney(amt, rec.currency)}`);
    }
  }

  fixedTotalInBase = round2(fixedTotalInBase);

  const count = dueThisWeek.length;
  const title =
    count === 1
      ? "📅 1 cobro programado esta semana"
      : `📅 ${count} cobros programados esta semana`;

  const visibleItems = summaryParts.slice(0, 4);
  const overflowCount = summaryParts.length - visibleItems.length;
  const itemsLine =
    overflowCount > 0
      ? `${visibleItems.join(" · ")} (+${overflowCount} más)`
      : visibleItems.join(" · ");

  const footerParts: string[] = [];
  if (fixedTotalInBase > 0) {
    footerParts.push(`Fijos: ${formatMoney(fixedTotalInBase, baseCurrency)}`);
  }
  if (variableCount > 0) {
    footerParts.push(
      variableCount === 1 ? "1 variable por confirmar" : `${variableCount} variables por confirmar`
    );
  }
  const footer = footerParts.length > 0 ? ` | ${footerParts.join(" + ")}` : "";
  const body = `${itemsLine}${footer}`;

  return {
    title,
    body,
    itemCount: count,
    fixedCount,
    variableCount,
    fixedTotalInBase,
    actionUrl: "/finanzas?ritual=cierre-semanal",
  };
}
