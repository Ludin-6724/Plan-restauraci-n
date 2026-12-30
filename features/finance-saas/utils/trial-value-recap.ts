import {
  formatMoney,
  type FinanceOverviewPayload,
} from "@/features/finance/types";

export interface TrialValueRecap {
  hasProgress: boolean;
  accountsCount: number;
  obligationsCount: number;
  transactionsCount: number;
  freeLiquidityInBase: number;
  freeLiquidityFormatted: string;
  baseCurrency: string;
  headline: string;
  summaryLine: string;
}

export type TrialValueRecapOverviewInput = {
  accounts: ReadonlyArray<
    Pick<
      FinanceOverviewPayload["accounts"][number],
      "account_type" | "is_active"
    >
  >;
  debts: ReadonlyArray<Pick<FinanceOverviewPayload["debts"][number], "status">>;
  recurring: ReadonlyArray<
    Pick<FinanceOverviewPayload["recurring"][number], "status">
  >;
  transactions?: ReadonlyArray<unknown> | null;
  preferences?: { base_currency?: string | null } | null;
  summary?: { projectedFreeLiquidityInBase?: number | null } | null;
};

/**
 * Computes an honest, real-data summary of what a SaaS trial or expired
 * customer has already organized in Colibrí Finanzas so `Mi Plan` connects
 * their real progress to activating the Founder Plan.
 */
export function buildTrialValueRecap(
  overview: TrialValueRecapOverviewInput | null | undefined,
  daysRemaining?: number | null
): TrialValueRecap | null {
  if (!overview) return null;

  const activeAccounts = overview.accounts.filter((a) => a.is_active !== false);
  const accountsCount = activeAccounts.length;
  const creditCardsCount = activeAccounts.filter(
    (a) => a.account_type === "credit_card"
  ).length;
  const activeDebtsCount = overview.debts.filter(
    (d) => d.status === "active"
  ).length;
  const activeRecurringCount = overview.recurring.filter(
    (r) => r.status === "active"
  ).length;
  const obligationsCount =
    creditCardsCount + activeDebtsCount + activeRecurringCount;
  const transactionsCount = (overview.transactions ?? []).length;
  const hasProgress =
    accountsCount > 0 || obligationsCount > 0 || transactionsCount > 0;

  const baseCurrency = overview.preferences?.base_currency ?? "GTQ";
  const freeLiquidityInBase = overview.summary?.projectedFreeLiquidityInBase ?? 0;
  const freeLiquidityFormatted = formatMoney(freeLiquidityInBase, baseCurrency);

  const safeDays =
    typeof daysRemaining === "number" && Number.isFinite(daysRemaining)
      ? Math.max(0, Math.floor(daysRemaining))
      : 0;

  const summaryLine =
    safeDays > 0
      ? `Ya tienes tu panel funcionando con datos reales. Activa tu Plan Fundador para conservar voz, escáner OCR y Coach IA sin interrupciones cuando terminen tus ${safeDays} ${safeDays === 1 ? "día" : "días"} de prueba.`
      : "Todo lo que ya ordenaste sigue intacto y disponible en modo manual. Reactiva tu Plan Fundador para recuperar captura por voz, foto de tickets, escáner OCR y Coach IA.";

  return {
    hasProgress,
    accountsCount,
    obligationsCount,
    transactionsCount,
    freeLiquidityInBase,
    freeLiquidityFormatted,
    baseCurrency,
    headline: "Lo que ya lograste ordenar en Colibrí",
    summaryLine,
  };
}
