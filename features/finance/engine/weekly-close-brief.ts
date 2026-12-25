import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceOverviewPayload,
} from "../types";
import {
  computeUpcomingObligationsWindows,
  type UpcomingObligationsWindowSummary,
} from "./upcoming-obligations-summary";

export const WEEKLY_CLOSE_RITUAL_PROMPT =
  "Iniciemos mi cierre financiero semanal rápido: revisemos mis saldos líquidos, gastos variables pendientes, pagos de los próximos 7 días y cobros por recibir.";

export interface WeeklyCloseVariableBill {
  id: string;
  name: string;
  dueDate: string;
  daysUntilDue: number;
  currency: string;
  referenceAmount: number | null;
}

export interface WeeklyCloseLiquidAccount {
  id: string;
  label: string;
  currency: string;
  balance: number;
  balanceInBase: number;
}

export interface WeeklyCloseReceivable {
  id: string;
  clientName: string;
  projectTitle: string;
  currency: string;
  remainingAmount: number;
  expectedDate: string;
  daysUntilExpected: number;
}

export interface WeeklyCloseBrief {
  today: string;
  baseCurrency: string;
  upcoming7d: UpcomingObligationsWindowSummary;
  pendingVariableBills7d: WeeklyCloseVariableBill[];
  liquidAccounts: WeeklyCloseLiquidAccount[];
  pendingReceivables7d: WeeklyCloseReceivable[];
}

/**
 * Pure deterministic 4-point checklist builder for the 2-minute weekly financial close ritual.
 * Reuses `computeUpcomingObligationsWindows` so multi-currency totals never drift.
 */
export function buildWeeklyCloseBrief(
  overview: Pick<
    FinanceOverviewPayload,
    "today" | "preferences" | "accounts" | "recurring" | "receivables" | "upcomingObligations"
  >
): WeeklyCloseBrief {
  const baseCur = overview.preferences.base_currency || "GTQ";
  const fxRates = overview.preferences.fx_rates ?? { USD: 7.75 };

  const [upcoming7d] = computeUpcomingObligationsWindows({
    obligations: overview.upcomingObligations,
    today: overview.today,
    baseCurrency: baseCur,
    fxRates,
    horizons: [7],
  });

  const pendingVariableBills7d: WeeklyCloseVariableBill[] = overview.recurring
    .filter(
      (r) =>
        r.status === "active" &&
        r.kind !== "income" &&
        r.isVariable &&
        r.daysUntilDue <= 7
    )
    .sort((a, b) => a.daysUntilDue - b.daysUntilDue)
    .map((r) => ({
      id: r.id,
      name: r.name,
      dueDate: r.next_due_date,
      daysUntilDue: r.daysUntilDue,
      currency: r.currency,
      referenceAmount: r.last_paid_amount ?? r.amount ?? null,
    }));

  const liquidAccounts: WeeklyCloseLiquidAccount[] = overview.accounts
    .filter(
      (a) =>
        a.account_type === "checking" ||
        a.account_type === "savings" ||
        a.account_type === "cash"
    )
    .map((a) => ({
      id: a.id,
      label: formatAccountDisplayName(a),
      currency: a.currency,
      balance: a.current_balance,
      balanceInBase: a.balanceInBase,
    }));

  const pendingReceivables7d: WeeklyCloseReceivable[] = (overview.receivables ?? [])
    .filter(
      (r) =>
        (r.status === "pending" || r.status === "partial") &&
        r.remaining_amount > 0 &&
        r.expected_date !== null &&
        r.daysUntilExpected !== null &&
        r.daysUntilExpected <= 7
    )
    .sort((a, b) => (a.daysUntilExpected ?? 99) - (b.daysUntilExpected ?? 99))
    .map((r) => ({
      id: r.id,
      clientName: r.client_name,
      projectTitle: r.project_title,
      currency: r.currency,
      remainingAmount: r.remaining_amount,
      expectedDate: r.expected_date!,
      daysUntilExpected: r.daysUntilExpected!,
    }));

  return {
    today: overview.today,
    baseCurrency: baseCur,
    upcoming7d: upcoming7d!,
    pendingVariableBills7d,
    liquidAccounts,
    pendingReceivables7d,
  };
}

/**
 * Formats the compact `FINANCE_WEEKLY_CLOSE` context block injected into Colibrí's prompt.
 */
export function formatWeeklyCloseContextBlock(
  overview: Pick<
    FinanceOverviewPayload,
    "today" | "preferences" | "accounts" | "recurring" | "receivables" | "upcomingObligations"
  >
): string {
  const brief = buildWeeklyCloseBrief(overview);
  const baseCur = brief.baseCurrency;

  const formatBuckets = (
    buckets: UpcomingObligationsWindowSummary["contado"]["byCurrency"],
    totalInBase: number
  ) => {
    if (buckets.length === 0) return formatMoney(0, baseCur);
    const parts = buckets.map((b) =>
      b.currency === baseCur
        ? `${b.currency}: ${formatMoney(b.nativeTotal, b.currency)}`
        : `${b.currency}: ${formatMoney(b.nativeTotal, b.currency)} (≈ ${formatMoney(b.equivalentInBase, baseCur)})`
    );
    return `${parts.join(" + ")} => TOTAL ${formatMoney(totalInBase, baseCur)}`;
  };

  const w = brief.upcoming7d;
  const obligationsPart =
    w.itemCount === 0
      ? "0 pagos pendientes esta semana"
      : w.hasCreditCard
        ? `${w.itemCount} pagos · CONTADO=[${formatBuckets(w.contado.byCurrency, w.contado.totalInBase)}] | SOLO_MINIMO=[${formatBuckets(w.minimum.byCurrency, w.minimum.totalInBase)}]`
        : `${w.itemCount} pagos · TOTAL=[${formatBuckets(w.contado.byCurrency, w.contado.totalInBase)}]`;

  const variablesPart =
    brief.pendingVariableBills7d.length === 0
      ? "ninguno"
      : brief.pendingVariableBills7d
          .map((v) => {
            const ref = v.referenceAmount
              ? ` (ref ~${formatMoney(v.referenceAmount, v.currency)})`
              : " (sin monto)";
            return `${v.name} [${v.dueDate}]${ref}`;
          })
          .join(", ");

  const liquidPart =
    brief.liquidAccounts.length === 0
      ? "ninguna registrada"
      : brief.liquidAccounts
          .map((a) => `${a.label}=${formatMoney(a.balance, a.currency)}`)
          .join(", ");

  const receivablesPart =
    brief.pendingReceivables7d.length === 0
      ? "ninguno esta semana"
      : brief.pendingReceivables7d
          .map((r) => {
            const tag =
              r.daysUntilExpected < 0
                ? `atrasado ${Math.abs(r.daysUntilExpected)}d`
                : r.daysUntilExpected === 0
                  ? "hoy"
                  : `en ${r.daysUntilExpected}d`;
            return `${r.clientName} (${r.projectTitle}) ${formatMoney(r.remainingAmount, r.currency)} [${tag}]`;
          })
          .join(", ");

  return [
    `FINANCE_WEEKLY_CLOSE (checklist 2 min al ${brief.today}):`,
    `1) PAGOS_7D (hasta ${w.untilDate}): ${obligationsPart}`,
    `2) VARIABLES_7D_POR_CONFIRMAR: ${variablesPart}`,
    `3) CUENTAS_LIQUIDAS_A_CUADRAR: ${liquidPart}`,
    `4) COBROS_ESPERADOS_7D: ${receivablesPart}`,
  ].join("\n");
}
