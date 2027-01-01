import type {
  FinanceAccount,
  FinanceInvoiceSource,
  FinanceSatDeclaration,
  FinanceSatMonthlySummary,
  FinanceTransaction,
  SatDeclarationStatus,
} from "../types";
import { convertAmountBetweenCurrencies } from "./billing-cycle";

const MONTHS_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
] as const;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function daysInYearMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

export function getPreviousPeriodMonth(periodMonth: string): string {
  const [yRaw, mRaw] = periodMonth.split("-").map(Number);
  const year = Number.isFinite(yRaw) ? yRaw : 2026;
  const month = Number.isFinite(mRaw) ? mRaw : 1;
  if (month <= 1) {
    return `${year - 1}-12`;
  }
  return `${year}-${String(month - 1).padStart(2, "0")}`;
}

export function formatPeriodMonthLabelEs(periodMonth: string): string {
  const [yRaw, mRaw] = periodMonth.split("-").map(Number);
  const monthIdx = (Number.isFinite(mRaw) ? mRaw : 1) - 1;
  const name = MONTHS_ES[monthIdx] ?? periodMonth;
  return Number.isFinite(yRaw) ? `${name} ${yRaw}` : name;
}

export const DEFAULT_SAT_REMINDER_DAYS: readonly number[] = [31];

/**
 * Clamps configured day-of-month reminder triggers (default [31] = last day of month)
 * to the actual length of the target month so day 31 fires on Feb 28/29 or Apr 30.
 */
export function resolveEffectiveReminderDaysForMonth(
  year: number,
  month1To12: number,
  configuredDays: number[] = [...DEFAULT_SAT_REMINDER_DAYS]
): number[] {
  const maxDay = daysInYearMonth(year, month1To12);
  const source =
    configuredDays.length > 0 ? configuredDays : [...DEFAULT_SAT_REMINDER_DAYS];
  const clamped = source
    .map((d) => Math.round(Number(d)))
    .filter((d) => Number.isFinite(d) && d >= 1 && d <= 31)
    .map((d) => Math.min(d, maxDay));
  return [...new Set(clamped)].sort((a, b) => a - b);
}

export type SatReminderTrigger =
  | {
      kind: "month_end_closing";
      periodMonth: string;
      triggerDay: number;
      daysLeftInMonth: number;
    }
  | {
      kind: "previous_month_pending";
      periodMonth: string;
      triggerDay: number;
      daysLeftInMonth: 0;
    };

/**
 * Evaluates whether a SAT monthly tax reminder should fire on `localDate` (YYYY-MM-DD):
 * 1) End-of-month closing reminder for `currentMonth` on configured reminder days (default: last day of month)
 *    if `currentMonthStatus === "pending"`.
 * 2) Start-of-month follow-up reminders (days 1, 3, 5) for `previousMonth` if `previousMonthStatus === "pending"`.
 */
export function evaluateSatReminderTriggersForDate(params: {
  localDate: string; // YYYY-MM-DD
  configuredDays: number[];
  currentMonthStatus: SatDeclarationStatus;
  previousMonthStatus: SatDeclarationStatus;
  previousMonthHasInvoicedOrEnabled: boolean;
}): SatReminderTrigger[] {
  const [yRaw, mRaw, dRaw] = params.localDate.split("-").map(Number);
  if (!Number.isFinite(yRaw) || !Number.isFinite(mRaw) || !Number.isFinite(dRaw)) {
    return [];
  }
  const currentPeriod = `${yRaw}-${String(mRaw).padStart(2, "0")}`;
  const prevPeriod = getPreviousPeriodMonth(currentPeriod);
  const maxDay = daysInYearMonth(yRaw, mRaw);
  const triggers: SatReminderTrigger[] = [];

  if (
    params.previousMonthStatus === "pending" &&
    params.previousMonthHasInvoicedOrEnabled &&
    (dRaw === 1 || dRaw === 3 || dRaw === 5)
  ) {
    triggers.push({
      kind: "previous_month_pending",
      periodMonth: prevPeriod,
      triggerDay: dRaw,
      daysLeftInMonth: 0,
    });
  }

  if (params.currentMonthStatus === "pending") {
    const effectiveDays = resolveEffectiveReminderDaysForMonth(
      yRaw,
      mRaw,
      params.configuredDays
    );
    if (effectiveDays.includes(dRaw)) {
      triggers.push({
        kind: "month_end_closing",
        periodMonth: currentPeriod,
        triggerDay: dRaw,
        daysLeftInMonth: Math.max(0, maxDay - dRaw),
      });
    }
  }

  return triggers;
}

/**
 * Resolves the user's dedicated Recurrente gateway holding account (if configured or named "Recurrente").
 */
export function resolveRecurrenteHoldingAccount(
  accounts: ReadonlyArray<Pick<FinanceAccount, "id" | "name" | "institution" | "account_type" | "currency" | "current_balance" | "is_active">>,
  preferredAccountId?: string | null
): Pick<FinanceAccount, "id" | "name" | "institution" | "account_type" | "currency" | "current_balance" | "is_active"> | null {
  const activeLiquid = accounts.filter(
    (a) =>
      a.is_active &&
      (a.account_type === "checking" ||
        a.account_type === "savings" ||
        a.account_type === "cash")
  );
  if (preferredAccountId) {
    const exact = activeLiquid.find((a) => a.id === preferredAccountId);
    if (exact) return exact;
  }
  const byName = activeLiquid.find(
    (a) =>
      a.name.toLowerCase().includes("recurrente") ||
      a.institution.toLowerCase().includes("recurrente")
  );
  return byName ?? null;
}

/**
 * Computes monthly Guatemala SAT invoiced revenue and estimated tax strictly from
 * `tx_type === "income"` transactions where `is_invoiced === true`.
 * Transfers (such as Recurrente -> Bank withdrawals) and uninvoiced income are strictly excluded.
 */
export function computeSatMonthlySummary(params: {
  periodMonth: string; // YYYY-MM
  transactions: ReadonlyArray<
    Pick<
      FinanceTransaction,
      | "tx_type"
      | "tx_date"
      | "amount"
      | "currency"
      | "amount_in_base"
      | "is_invoiced"
      | "invoice_source"
    >
  >;
  taxRatePct: number;
  baseCurrency: string;
  fxRates: Record<string, number>;
  declaration?: FinanceSatDeclaration | null;
}): FinanceSatMonthlySummary {
  const safeRate = Math.max(0, Math.min(50, Number(params.taxRatePct) || 0));
  let invoicedSubscriptionsGtq = 0;
  let invoicedDevelopmentsGtq = 0;
  let invoicedOtherGtq = 0;
  let uninvoicedIncomeGtq = 0;
  let invoicedTxCount = 0;

  for (const tx of params.transactions) {
    if (tx.tx_type !== "income") continue;
    if (!tx.tx_date || tx.tx_date.slice(0, 7) !== params.periodMonth) continue;

    const amountGtq =
      tx.currency === "GTQ"
        ? Number(tx.amount) || 0
        : params.baseCurrency === "GTQ" && Number(tx.amount_in_base) > 0
          ? Number(tx.amount_in_base)
          : convertAmountBetweenCurrencies(
              Number(tx.amount) || 0,
              tx.currency || "GTQ",
              "GTQ",
              params.baseCurrency,
              params.fxRates
            );

    if (amountGtq <= 0) continue;

    if (!tx.is_invoiced) {
      uninvoicedIncomeGtq += amountGtq;
      continue;
    }

    invoicedTxCount += 1;
    const src: FinanceInvoiceSource = tx.invoice_source ?? "";
    if (src === "subscription") {
      invoicedSubscriptionsGtq += amountGtq;
    } else if (src === "development") {
      invoicedDevelopmentsGtq += amountGtq;
    } else {
      invoicedOtherGtq += amountGtq;
    }
  }

  invoicedSubscriptionsGtq = round2(invoicedSubscriptionsGtq);
  invoicedDevelopmentsGtq = round2(invoicedDevelopmentsGtq);
  invoicedOtherGtq = round2(invoicedOtherGtq);
  uninvoicedIncomeGtq = round2(uninvoicedIncomeGtq);
  const totalInvoicedGtq = round2(
    invoicedSubscriptionsGtq + invoicedDevelopmentsGtq + invoicedOtherGtq
  );
  const estimatedTaxGtq = round2(totalInvoicedGtq * (safeRate / 100));

  const decl = params.declaration ?? null;
  return {
    periodMonth: params.periodMonth,
    periodLabel: formatPeriodMonthLabelEs(params.periodMonth),
    invoicedSubscriptionsGtq,
    invoicedDevelopmentsGtq,
    invoicedOtherGtq,
    totalInvoicedGtq,
    uninvoicedIncomeGtq,
    invoicedTxCount,
    taxRatePct: safeRate,
    estimatedTaxGtq,
    status: decl?.status ?? "pending",
    paidTaxGtq: decl?.paid_tax_gtq ?? null,
    satFormReference: decl?.sat_form_reference ?? "",
    declaredAt: decl?.declared_at ?? null,
    declaration: decl,
  };
}
