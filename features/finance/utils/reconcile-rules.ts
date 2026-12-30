import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccount,
  type FinanceTxType,
} from "../types";
import { round2 } from "../engine/billing-cycle";

export const ACCOUNT_RECONCILE_REASONS = [
  "infile_fel_fee",
  "gateway_bank_fee",
  "account_transfer",
  "untracked_expense",
  "other",
] as const;

export type AccountReconcileReasonCode =
  (typeof ACCOUNT_RECONCILE_REASONS)[number];

export type ReconcileDirection = "shortfall" | "surplus";

export interface AccountReconcileReasonOption {
  code: AccountReconcileReasonCode;
  label: string;
  shortLabel: string;
  placeholder: string;
  allowedDirections: readonly ReconcileDirection[];
}

export const ACCOUNT_RECONCILE_REASON_OPTIONS: readonly AccountReconcileReasonOption[] =
  [
    {
      code: "infile_fel_fee",
      label: "Registro FEL / INFILE",
      shortLabel: "FEL / INFILE",
      placeholder: "Ej. Cobro automático certificación FEL INFILE en Recurrente",
      allowedDirections: ["shortfall"],
    },
    {
      code: "gateway_bank_fee",
      label: "Comisión pasarela / banco",
      shortLabel: "Comisión",
      placeholder: "Ej. Comisión de transacción Recurrente o cargo bancario",
      allowedDirections: ["shortfall"],
    },
    {
      code: "account_transfer",
      label: "Transferencia entre cuentas",
      shortLabel: "Transferencia",
      placeholder: "Ej. Retiro de Cuenta Recurrente a Ahorros Banrural",
      allowedDirections: ["shortfall", "surplus"],
    },
    {
      code: "untracked_expense",
      label: "Gastos menores sin anotar",
      shortLabel: "Gastos menores",
      placeholder: "Ej. Compras o retiros pequeños sin registrar",
      allowedDirections: ["shortfall"],
    },
    {
      code: "other",
      label: "Otro motivo",
      shortLabel: "Otro motivo",
      placeholder: "Describe brevemente la razón del cuadre o descuadre…",
      allowedDirections: ["shortfall", "surplus"],
    },
  ];

export function getReconcileReasonOptionsForDelta(
  delta: number
): AccountReconcileReasonOption[] {
  const direction: ReconcileDirection = delta < 0 ? "shortfall" : "surplus";
  return ACCOUNT_RECONCILE_REASON_OPTIONS.filter((opt) =>
    opt.allowedDirections.includes(direction)
  );
}

export function getDefaultReconcileReasonForAccount(params: {
  accountName: string;
  institution?: string;
  delta: number;
}): AccountReconcileReasonCode {
  const { accountName, institution = "", delta } = params;
  const hay = `${accountName} ${institution}`.toLowerCase();
  if (delta > 0) {
    return hay.includes("banrural") || hay.includes("industrial") || hay.includes("bi")
      ? "account_transfer"
      : "other";
  }
  const absDelta = Math.abs(delta);
  if (hay.includes("recurrente")) {
    return absDelta <= 2 ? "infile_fel_fee" : "gateway_bank_fee";
  }
  if (absDelta > 0 && absDelta <= 2.5 && (hay.includes("banrural") || hay.includes("ahorro"))) {
    return "infile_fel_fee";
  }
  return "other";
}

export interface ReconcileTransactionSpec {
  tx_type: FinanceTxType;
  amount: number;
  currency: string;
  account_id: string;
  counterparty_account_id: string | null;
  category_slug: string;
  merchant: string;
  description: string;
  tags: string[];
  reason_code: AccountReconcileReasonCode;
}

/**
 * Pure accounting resolver for liquid-account balance reconciliation ("Arqueo").
 * Converts a balance discrepancy into the semantically accurate ledger entry:
 * - INFILE FEL / gateway fees -> `expense` (`impuestos_comisiones`)
 * - Inter-account transfer -> `transfer` updating BOTH source and destination accounts
 * - Untracked expenses / other -> `balance_adjustment` (`ajuste_arqueo`)
 */
export function buildReconcileTransactionSpec(params: {
  account: Pick<
    FinanceAccount,
    "id" | "name" | "last4" | "currency" | "current_balance"
  >;
  countedBalance: number;
  reasonCode?: AccountReconcileReasonCode;
  counterpartyAccount?: Pick<FinanceAccount, "id" | "name" | "last4" | "currency"> | null;
  notes?: string;
}): { delta: number; spec: ReconcileTransactionSpec | null } {
  const { account, counterpartyAccount = null } = params;
  const counted = round2(params.countedBalance);
  if (!Number.isFinite(counted)) {
    throw new Error("El saldo real contado no es válido.");
  }

  const current = round2(Number(account.current_balance ?? 0));
  const delta = round2(counted - current);
  if (Math.abs(delta) < 0.01) {
    return { delta: 0, spec: null };
  }

  const absDelta = round2(Math.abs(delta));
  const isShortfall = delta < 0;
  const reason: AccountReconcileReasonCode = params.reasonCode ?? "other";
  const cleanNote = (params.notes ?? "").trim();
  const extraNote = cleanNote ? ` · ${cleanNote}` : "";
  const accountLabel = formatAccountDisplayName(account);
  const transitionSummary = `${formatMoney(current, account.currency)} → ${formatMoney(counted, account.currency)} (${formatMoney(delta, account.currency, { signed: true })})`;

  if (reason === "account_transfer") {
    if (!counterpartyAccount) {
      throw new Error(
        "Selecciona la otra cuenta involucrada en la transferencia para cuadrar el arqueo."
      );
    }
    if (counterpartyAccount.id === account.id) {
      throw new Error(
        "La cuenta contraparte debe ser distinta a la cuenta que estás cuadrando."
      );
    }
    const counterpartyLabel = formatAccountDisplayName(counterpartyAccount);
    if (isShortfall) {
      // Money left `account` into `counterpartyAccount`
      return {
        delta,
        spec: {
          tx_type: "transfer",
          amount: absDelta,
          currency: account.currency,
          account_id: account.id,
          counterparty_account_id: counterpartyAccount.id,
          category_slug: "transferencia",
          merchant: `Transferencia → ${counterpartyLabel}`,
          description: `Arqueo (envío a ${counterpartyLabel}): ${transitionSummary}${extraNote}`,
          tags: ["arqueo", "transferencia"],
          reason_code: reason,
        },
      };
    }

    // Surplus: money entered `account` FROM `counterpartyAccount`
    return {
      delta,
      spec: {
        tx_type: "transfer",
        amount: absDelta,
        currency: account.currency,
        account_id: counterpartyAccount.id,
        counterparty_account_id: account.id,
        category_slug: "transferencia",
        merchant: `Transferencia ← ${counterpartyLabel}`,
        description: `Arqueo (recibido desde ${counterpartyLabel}): ${transitionSummary}${extraNote}`,
        tags: ["arqueo", "transferencia"],
        reason_code: reason,
      },
    };
  }

  if (isShortfall && reason === "infile_fel_fee") {
    return {
      delta,
      spec: {
        tx_type: "expense",
        amount: absDelta,
        currency: account.currency,
        account_id: account.id,
        counterparty_account_id: null,
        category_slug: "impuestos_comisiones",
        merchant: "INFILE · Registro FEL",
        description: `Arqueo · Registro FEL INFILE (${accountLabel}): ${transitionSummary}${extraNote}`,
        tags: ["arqueo", "infile", "fel"],
        reason_code: reason,
      },
    };
  }

  if (isShortfall && reason === "gateway_bank_fee") {
    return {
      delta,
      spec: {
        tx_type: "expense",
        amount: absDelta,
        currency: account.currency,
        account_id: account.id,
        counterparty_account_id: null,
        category_slug: "impuestos_comisiones",
        merchant: `Comisión pasarela / banco · ${accountLabel}`,
        description: `Arqueo · Comisión de transacción (${accountLabel}): ${transitionSummary}${extraNote}`,
        tags: ["arqueo", "comision"],
        reason_code: reason,
      },
    };
  }

  const directionTag = isShortfall ? "faltante" : "sobrante";
  const directionLabel = isShortfall ? "Faltante" : "Sobrante";
  const reasonPrefix =
    reason === "untracked_expense" && isShortfall
      ? "Gastos menores sin anotar · "
      : "";

  return {
    delta,
    spec: {
      tx_type: "balance_adjustment",
      amount: absDelta,
      currency: account.currency,
      account_id: account.id,
      counterparty_account_id: null,
      category_slug: "ajuste_arqueo",
      merchant: `Ajuste de saldo · ${accountLabel}`,
      description: `${reasonPrefix}${directionLabel}: ${transitionSummary}${extraNote}`,
      tags: ["arqueo", directionTag],
      reason_code: reason,
    },
  };
}
