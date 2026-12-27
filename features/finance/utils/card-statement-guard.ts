import type { ExtractedStatementItem } from "../services/statement-vision-extractor";

export interface ExistingCardStatementSnapshot {
  currency: string;
  current_balance: number;
  secondary_currency: string | null;
  secondary_balance: number;
  secondary_statement_balance: number | null;
  secondary_minimum_payment: number | null;
}

export interface SecondaryDropGuardState {
  currency: string;
  previousBalance: number;
  previousStatement: number | null;
  previousMinimum: number | null;
  capturedBalance: number;
  mode: "preserved" | "confirmed_zero";
}

export interface PrimaryDropGuardState {
  currency: string;
  previousBalance: number;
}

export interface CardStatementGuardResult {
  hasSecondary: boolean;
  secondaryCurrency: string;
  secondaryBalance: string;
  secondaryStatementBalance: string;
  secondaryMinimumPayment: string;
  secondaryDropGuard: SecondaryDropGuardState | null;
  primaryDropGuard: PrimaryDropGuardState | null;
}

/**
 * Protects existing dual-currency credit cards from silent USD (or secondary currency)
 * debt erasure when a bank summary table shows `$ 0.00` right after cut-off
 * (e.g. Banco Industrial summary table vs. Pago Tarjeta de Crédito detail screen).
 */
export function applyExistingCardDualCurrencyGuard(
  extracted: Pick<
    ExtractedStatementItem,
    | "kind"
    | "currency"
    | "current_balance"
    | "secondary_currency"
    | "secondary_balance"
    | "secondary_statement_balance"
    | "secondary_minimum_payment"
  >,
  existingSnapshot: ExistingCardStatementSnapshot | null
): CardStatementGuardResult {
  const defaultSecCurrency =
    extracted.secondary_currency ??
    existingSnapshot?.secondary_currency ??
    (extracted.currency === "USD" ? "GTQ" : "USD");

  const extractedHasSecondary = Boolean(extracted.secondary_currency);
  const extractedSecBalance = extractedHasSecondary
    ? Math.max(0, Number(extracted.secondary_balance) || 0)
    : 0;

  const existingHasSecondaryDebt = Boolean(
    extracted.kind === "credit_card" &&
      existingSnapshot?.secondary_currency &&
      existingSnapshot.secondary_currency !== extracted.currency &&
      Number(existingSnapshot.secondary_balance) > 0
  );

  const primaryDropGuard: PrimaryDropGuardState | null =
    extracted.kind === "credit_card" &&
    existingSnapshot &&
    Number(existingSnapshot.current_balance) > 0 &&
    Math.max(0, Number(extracted.current_balance) || 0) <= 0
      ? {
          currency: existingSnapshot.currency,
          previousBalance: Number(existingSnapshot.current_balance),
        }
      : null;

  // Guard trigger: card already carries secondary-currency debt, but the new capture
  // omits the secondary currency or reports 0.00 (common bank portal artifact post cut-off).
  if (existingHasSecondaryDebt && existingSnapshot && extractedSecBalance <= 0) {
    const prevBal = Number(existingSnapshot.secondary_balance);
    const prevStmt =
      existingSnapshot.secondary_statement_balance !== null &&
      existingSnapshot.secondary_statement_balance !== undefined
        ? Number(existingSnapshot.secondary_statement_balance)
        : null;
    const prevMin =
      existingSnapshot.secondary_minimum_payment !== null &&
      existingSnapshot.secondary_minimum_payment !== undefined
        ? Number(existingSnapshot.secondary_minimum_payment)
        : null;

    return {
      hasSecondary: true,
      secondaryCurrency: existingSnapshot.secondary_currency!,
      secondaryBalance: String(prevBal),
      secondaryStatementBalance: prevStmt !== null ? String(prevStmt) : "",
      secondaryMinimumPayment: prevMin !== null ? String(prevMin) : "",
      secondaryDropGuard: {
        currency: existingSnapshot.secondary_currency!,
        previousBalance: prevBal,
        previousStatement: prevStmt,
        previousMinimum: prevMin,
        capturedBalance: 0,
        mode: "preserved",
      },
      primaryDropGuard,
    };
  }

  return {
    hasSecondary: extractedHasSecondary,
    secondaryCurrency: defaultSecCurrency,
    secondaryBalance: extractedHasSecondary ? String(extracted.secondary_balance) : "",
    secondaryStatementBalance:
      extractedHasSecondary && extracted.secondary_statement_balance !== null
        ? String(extracted.secondary_statement_balance)
        : "",
    secondaryMinimumPayment:
      extractedHasSecondary && extracted.secondary_minimum_payment !== null
        ? String(extracted.secondary_minimum_payment)
        : "",
    secondaryDropGuard: null,
    primaryDropGuard,
  };
}

/**
 * Computes field values when the user toggles between preserving previous secondary debt
 * and explicitly confirming a `$ 0.00` balance on a guarded OCR row.
 */
export function resolveSecondaryGuardSelection(
  guard: SecondaryDropGuardState,
  mode: "preserved" | "confirmed_zero"
): {
  hasSecondary: boolean;
  secondaryCurrency: string;
  secondaryBalance: string;
  secondaryStatementBalance: string;
  secondaryMinimumPayment: string;
  secondaryDropGuard: SecondaryDropGuardState;
} {
  if (mode === "confirmed_zero") {
    return {
      hasSecondary: true,
      secondaryCurrency: guard.currency,
      secondaryBalance: "0",
      secondaryStatementBalance: "0",
      secondaryMinimumPayment: "0",
      secondaryDropGuard: { ...guard, mode: "confirmed_zero" },
    };
  }

  return {
    hasSecondary: true,
    secondaryCurrency: guard.currency,
    secondaryBalance: String(guard.previousBalance),
    secondaryStatementBalance:
      guard.previousStatement !== null ? String(guard.previousStatement) : "",
    secondaryMinimumPayment:
      guard.previousMinimum !== null ? String(guard.previousMinimum) : "",
    secondaryDropGuard: { ...guard, mode: "preserved" },
  };
}
