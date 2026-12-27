import { convertAmountBetweenCurrencies } from "../engine/billing-cycle";
import {
  FINANCE_TX_TYPE_LABELS,
  getFinanceCategoryLabel,
  type FinanceAccountType,
  type FinanceTransaction,
  type FinanceTxType,
} from "../types";

export interface AccountMonthlyMovementItem {
  id: string;
  txDate: string;
  title: string;
  subtitle: string;
  txType: FinanceTxType;
  direction: "in" | "out";
  amount: number;
  currency: string;
  amountInAccountCurrency: number;
}

export interface AccountMonthlyActivitySummary {
  entries: AccountMonthlyMovementItem[];
  inflows: number;
  outflows: number;
  net: number;
  count: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function resolveDirectionForAccount(
  account: { id: string; account_type: FinanceAccountType },
  tx: FinanceTransaction
): "in" | "out" | null {
  const isSource = tx.account_id === account.id;
  const isCounterparty = tx.counterparty_account_id === account.id;
  if (!isSource && !isCounterparty) return null;

  const isLiability =
    account.account_type === "credit_card" || account.account_type === "loan";

  if (isLiability) {
    if (tx.tx_type === "card_payment" || tx.tx_type === "debt_payment") {
      // Payments reduce card/loan debt -> positive credit ("in")
      if (isCounterparty || (isSource && !tx.counterparty_account_id)) {
        return "in";
      }
      return null;
    }
    if (tx.tx_type === "transfer") {
      return isCounterparty ? "in" : "out";
    }
    if (tx.tx_type === "balance_adjustment") {
      return tx.tags.includes("faltante") ? "out" : "in";
    }
    if (
      tx.tx_type === "expense" ||
      tx.tx_type === "investment_expense" ||
      tx.tx_type === "investment_buy"
    ) {
      return isSource ? "out" : null;
    }
    if (tx.tx_type === "income") {
      return isSource ? "in" : null;
    }
    return null;
  }

  // Liquid accounts (cash, checking, savings, investment_cash)
  if (tx.tx_type === "transfer") {
    if (isCounterparty && !isSource) return "in";
    if (isSource) return "out";
    return null;
  }

  if (tx.tx_type === "balance_adjustment") {
    if (!isSource) return null;
    return tx.tags.includes("faltante") ? "out" : "in";
  }

  if (
    tx.tx_type === "income" ||
    tx.tx_type === "investment_sell" ||
    tx.tx_type === "investment_yield"
  ) {
    return isSource ? "in" : null;
  }

  if (
    tx.tx_type === "expense" ||
    tx.tx_type === "card_payment" ||
    tx.tx_type === "debt_payment" ||
    tx.tx_type === "investment_buy" ||
    tx.tx_type === "investment_expense"
  ) {
    return isSource ? "out" : null;
  }

  return null;
}

/**
 * Pure per-account monthly activity aggregator (zero extra API calls; uses the active
 * month's `overview.transactions`). Classifies inflows, outflows, and net delta in the
 * account's native currency.
 */
export function computeAccountMonthlyActivity(
  account: { id: string; account_type: FinanceAccountType; currency: string },
  transactions: FinanceTransaction[],
  baseCurrency: string,
  fxRates: Record<string, number>
): AccountMonthlyActivitySummary {
  const entries: AccountMonthlyMovementItem[] = [];
  let inflows = 0;
  let outflows = 0;

  for (const tx of transactions) {
    const direction = resolveDirectionForAccount(account, tx);
    if (!direction) continue;

    const amountInAccountCurrency =
      tx.currency === account.currency
        ? round2(Math.max(0, Number(tx.amount) || 0))
        : round2(
            convertAmountBetweenCurrencies(
              Math.max(0, Number(tx.amount) || 0),
              tx.currency,
              account.currency,
              baseCurrency,
              fxRates
            )
          );

    if (direction === "in") inflows += amountInAccountCurrency;
    else outflows += amountInAccountCurrency;

    const typeLabel = FINANCE_TX_TYPE_LABELS[tx.tx_type] ?? tx.tx_type;
    const catLabel =
      tx.category_slug && tx.tx_type !== "transfer" && tx.tx_type !== "card_payment"
        ? getFinanceCategoryLabel(tx.category_slug)
        : null;
    const title =
      tx.merchant?.trim() ||
      tx.description?.trim() ||
      catLabel ||
      typeLabel;
    const subtitle =
      catLabel && catLabel !== title
        ? `${typeLabel} · ${catLabel}`
        : tx.description?.trim() && tx.description.trim() !== title
          ? `${typeLabel} · ${tx.description.trim()}`
          : typeLabel;

    entries.push({
      id: tx.id,
      txDate: tx.tx_date,
      title,
      subtitle,
      txType: tx.tx_type,
      direction,
      amount: round2(Math.max(0, Number(tx.amount) || 0)),
      currency: tx.currency,
      amountInAccountCurrency,
    });
  }

  entries.sort((a, b) => {
    const byDate = b.txDate.localeCompare(a.txDate);
    if (byDate !== 0) return byDate;
    return b.id.localeCompare(a.id);
  });

  const cleanInflows = round2(inflows);
  const cleanOutflows = round2(outflows);
  return {
    entries,
    inflows: cleanInflows,
    outflows: cleanOutflows,
    net: round2(cleanInflows - cleanOutflows),
    count: entries.length,
  };
}
