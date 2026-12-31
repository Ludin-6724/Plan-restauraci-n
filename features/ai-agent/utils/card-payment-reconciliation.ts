import {
  formatAccountDisplayName,
  formatMoney,
  normalizeCurrencyCode,
} from "@/features/finance/types";
import {
  convertAmountBetweenCurrencies,
  convertToBaseCurrency,
  round2,
} from "@/features/finance/engine/billing-cycle";
import type {
  BosqueOperation,
  FinanceAccountData,
  HydratedFinanceAccountItem,
} from "../types/bosque-operations";

export interface CardPaymentFollowUpAction {
  label: string;
  prompt?: string;
  href?: string;
}

export interface ResolvedCardPaymentBreakdown {
  tier: "full" | "minimum" | "custom";
  primaryCurrency: string;
  secondaryCurrency: string | null;
  primaryPaid: number;
  secondaryPaid: number;
  registeredPrimaryMin: number;
  registeredSecondaryMin: number;
  registeredPrimaryFull: number;
  registeredSecondaryFull: number;
  needsCrossCurrencyFx: boolean;
  hasExplicitFx: boolean;
  configuredFxRate: number;
  effectiveFxRate: number;
  secondaryDebitInSource: number;
  totalDebitInSource: number;
  sourceCurrency: string;
}

export type CardPaymentAuditStatus =
  | "matched"
  | "partial_pocket"
  | "needs_reconciliation"
  | "fx_pending";

export interface CardPaymentDiscrepancyAssessment {
  hasDiscrepancy: boolean;
  hasMinimumMismatch: boolean;
  missingPrimaryMinimum: boolean;
  missingSecondaryMinimum: boolean;
  hasPartialMinimumPocket: boolean;
  isStaleCutoff: boolean;
  hasSourceShortfall: boolean;
  primaryMinDelta: number;
  secondaryMinDelta: number;
  auditStatus: CardPaymentAuditStatus;
  auditTitle: string;
  auditDetail: string;
  requiresConfirmationReason:
    | "partial_pocket"
    | "minimum_mismatch"
    | "stale_cutoff"
    | "source_shortfall"
    | "fx_unconfirmed"
    | null;
  warningText: string | null;
  postExecutionPrompt: string | null;
  recommendedActions: CardPaymentFollowUpAction[];
}

function round6(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1_000_000) / 1_000_000;
}

function formatDualAmount(
  primary: number,
  primaryCurrency: string,
  secondary: number,
  secondaryCurrency: string | null
): string {
  const parts: string[] = [];
  if (primary > 0 || !secondaryCurrency || secondary <= 0) {
    parts.push(formatMoney(primary, primaryCurrency));
  }
  if (secondaryCurrency && secondary > 0) {
    parts.push(formatMoney(secondary, secondaryCurrency));
  }
  return parts.join(" + ");
}

/**
 * Resolves exact payment amounts per currency pocket, bank FX rate, and exact source
 * account debit for a `FINANCE_ACCOUNT` (`MARK_CARD_PAID`) operation.
 */
export function resolveCardPaymentBreakdown(params: {
  data: Partial<FinanceAccountData> | null | undefined;
  card: HydratedFinanceAccountItem | null | undefined;
  sourceAccount: HydratedFinanceAccountItem | null | undefined;
  baseCurrency?: string;
  fxRates?: Record<string, number>;
}): ResolvedCardPaymentBreakdown {
  const { data, card, sourceAccount } = params;
  const normBase = normalizeCurrencyCode(params.baseCurrency ?? "GTQ", "GTQ");
  const fxRates = params.fxRates ?? { USD: 7.75 };

  const primaryCurrency = normalizeCurrencyCode(
    card?.currency ?? data?.currency ?? normBase,
    normBase
  );
  const secondaryCurrency = card?.secondaryCurrency
    ? normalizeCurrencyCode(card.secondaryCurrency, "USD")
    : null;
  const sourceCurrency = normalizeCurrencyCode(
    sourceAccount?.currency ?? normBase,
    normBase
  );

  const tier: "full" | "minimum" | "custom" =
    data?.payment_tier ?? (data?.paid_amount || data?.secondary_paid_amount ? "custom" : "full");

  const registeredPrimaryMin = round2(Math.max(0, Number(card?.minimumPayment ?? 0) || 0));
  const registeredSecondaryMin = secondaryCurrency
    ? round2(Math.max(0, Number(card?.secondaryMinimumPayment ?? 0) || 0))
    : 0;
  const registeredPrimaryFull = round2(
    Math.max(
      0,
      Number(
        card?.statementBalance !== null &&
          card?.statementBalance !== undefined &&
          card.statementBalance > 0
          ? card.statementBalance
          : card?.currentBalance ?? 0
      ) || 0
    )
  );
  const registeredSecondaryFull = secondaryCurrency
    ? round2(
        Math.max(
          0,
          Number(
            card?.secondaryStatementBalance !== null &&
              card?.secondaryStatementBalance !== undefined &&
              card.secondaryStatementBalance > 0
              ? card.secondaryStatementBalance
              : card?.secondaryBalance ?? 0
          ) || 0
        )
      )
    : 0;

  const hasExplicitPrimary =
    typeof data?.paid_amount === "number" &&
    Number.isFinite(data.paid_amount) &&
    data.paid_amount > 0;
  const hasExplicitSecondary =
    typeof data?.secondary_paid_amount === "number" &&
    Number.isFinite(data.secondary_paid_amount) &&
    data.secondary_paid_amount > 0;

  const explicitCurNorm = data?.currency
    ? normalizeCurrencyCode(data.currency, primaryCurrency)
    : null;
  const paidOnlyInSecondary = Boolean(
    hasExplicitPrimary &&
      !hasExplicitSecondary &&
      secondaryCurrency &&
      explicitCurNorm === secondaryCurrency &&
      explicitCurNorm !== primaryCurrency
  );

  let primaryPaid = 0;
  let secondaryPaid = 0;
  if (paidOnlyInSecondary) {
    primaryPaid = 0;
    secondaryPaid = round2(data!.paid_amount!);
  } else if (hasExplicitPrimary || hasExplicitSecondary) {
    primaryPaid = hasExplicitPrimary ? round2(data!.paid_amount!) : 0;
    secondaryPaid = secondaryCurrency && hasExplicitSecondary ? round2(data!.secondary_paid_amount!) : 0;
  } else if (tier === "minimum") {
    primaryPaid = registeredPrimaryMin;
    secondaryPaid = registeredSecondaryMin;
  } else if (tier === "full") {
    primaryPaid = registeredPrimaryFull;
    secondaryPaid = registeredSecondaryFull;
  }

  const configuredFxRate = secondaryCurrency
    ? (typeof fxRates[secondaryCurrency] === "number" &&
      Number.isFinite(fxRates[secondaryCurrency]) &&
      fxRates[secondaryCurrency]! > 0
        ? fxRates[secondaryCurrency]!
        : convertToBaseCurrency(1, secondaryCurrency, normBase, fxRates).fxRateToBase)
    : 1;

  const explicitRate =
    typeof data?.fx_rate === "number" && Number.isFinite(data.fx_rate) && data.fx_rate > 0
      ? data.fx_rate
      : null;
  const explicitSecondarySource =
    typeof data?.secondary_source_amount === "number" &&
    Number.isFinite(data.secondary_source_amount) &&
    data.secondary_source_amount > 0
      ? round2(data.secondary_source_amount)
      : null;

  const needsCrossCurrencyFx = Boolean(
    secondaryCurrency && secondaryPaid > 0 && sourceCurrency !== secondaryCurrency
  );
  const hasExplicitFx = Boolean(explicitRate !== null || explicitSecondarySource !== null);

  const effectiveFxRate =
    explicitRate !== null
      ? round6(explicitRate)
      : explicitSecondarySource !== null && secondaryPaid > 0 && sourceCurrency === normBase
        ? round6(explicitSecondarySource / secondaryPaid)
        : configuredFxRate;

  let secondaryDebitInSource = 0;
  if (secondaryCurrency && secondaryPaid > 0) {
    if (sourceCurrency === secondaryCurrency) {
      secondaryDebitInSource = round2(secondaryPaid);
    } else if (explicitSecondarySource !== null && sourceCurrency === normBase) {
      secondaryDebitInSource = explicitSecondarySource;
    } else if (sourceCurrency === normBase) {
      secondaryDebitInSource = round2(secondaryPaid * effectiveFxRate);
    } else {
      secondaryDebitInSource = convertAmountBetweenCurrencies(
        secondaryPaid,
        secondaryCurrency,
        sourceCurrency,
        normBase,
        { ...fxRates, [secondaryCurrency]: effectiveFxRate }
      );
    }
  }

  const primaryDebitInSource =
    primaryPaid > 0
      ? sourceCurrency === primaryCurrency
        ? round2(primaryPaid)
        : convertAmountBetweenCurrencies(
            primaryPaid,
            primaryCurrency,
            sourceCurrency,
            normBase,
            fxRates
          )
      : 0;

  return {
    tier,
    primaryCurrency,
    secondaryCurrency,
    primaryPaid,
    secondaryPaid,
    registeredPrimaryMin,
    registeredSecondaryMin,
    registeredPrimaryFull,
    registeredSecondaryFull,
    needsCrossCurrencyFx,
    hasExplicitFx,
    configuredFxRate,
    effectiveFxRate,
    secondaryDebitInSource,
    totalDebitInSource: round2(primaryDebitInSource + secondaryDebitInSource),
    sourceCurrency,
  };
}

/**
 * Evaluates registered minimum vs paid amount mismatches, stale statement captures,
 * logged card expenses, and source-account shortfalls so Colibrí can proactively
 * warn pre-confirm and propose an arqueo / statement sync post-confirm.
 */
export function evaluateCardPaymentDiscrepancy(params: {
  breakdown: ResolvedCardPaymentBreakdown;
  card: HydratedFinanceAccountItem | null | undefined;
  sourceAccount: HydratedFinanceAccountItem | null | undefined;
}): CardPaymentDiscrepancyAssessment {
  const { breakdown, card, sourceAccount } = params;

  const primaryMinDelta =
    breakdown.tier === "minimum" &&
    breakdown.registeredPrimaryMin > 0 &&
    breakdown.primaryPaid > 0
      ? round2(breakdown.primaryPaid - breakdown.registeredPrimaryMin)
      : 0;
  const secondaryMinDelta =
    breakdown.tier === "minimum" &&
    breakdown.secondaryCurrency &&
    breakdown.registeredSecondaryMin > 0 &&
    breakdown.secondaryPaid > 0
      ? round2(breakdown.secondaryPaid - breakdown.registeredSecondaryMin)
      : 0;

  const missingPrimaryMinimum = Boolean(
    breakdown.tier === "minimum" &&
      breakdown.registeredPrimaryMin > 0 &&
      breakdown.primaryPaid <= 0 &&
      breakdown.secondaryPaid > 0
  );
  const missingSecondaryMinimum = Boolean(
    breakdown.tier === "minimum" &&
      breakdown.secondaryCurrency &&
      breakdown.registeredSecondaryMin > 0 &&
      breakdown.secondaryPaid <= 0 &&
      breakdown.primaryPaid > 0
  );
  const hasPartialMinimumPocket = missingPrimaryMinimum || missingSecondaryMinimum;

  const hasPrimaryMismatch = Math.abs(primaryMinDelta) >= 1;
  const hasSecondaryMismatch = Math.abs(secondaryMinDelta) >= 0.5;
  const hasMinimumMismatch = hasPrimaryMismatch || hasSecondaryMismatch;
  const isStaleCutoff = Boolean(card?.needsFreshStatementCapture);
  const hasSourceShortfall = Boolean(
    sourceAccount &&
      breakdown.totalDebitInSource > 0 &&
      sourceAccount.currentBalance + 0.01 < breakdown.totalDebitInSource
  );
  const hasDiscrepancy =
    hasMinimumMismatch ||
    hasPartialMinimumPocket ||
    isStaleCutoff ||
    hasSourceShortfall;

  const cardLabel = card ? formatAccountDisplayName(card) : "tu tarjeta";
  const sourceLabel = sourceAccount ? formatAccountDisplayName(sourceAccount) : null;

  const monthExpPrimary = round2(Math.max(0, Number(card?.monthExpensesPrimary ?? 0) || 0));
  const monthExpSecondary = breakdown.secondaryCurrency
    ? round2(Math.max(0, Number(card?.monthExpensesSecondary ?? 0) || 0))
    : 0;
  const hasLoggedMonthExp = monthExpPrimary > 0 || monthExpSecondary > 0;
  const loggedExpText = hasLoggedMonthExp
    ? formatDualAmount(
        monthExpPrimary,
        breakdown.primaryCurrency,
        monthExpSecondary,
        breakdown.secondaryCurrency
      )
    : formatMoney(0, breakdown.primaryCurrency);

  const regMinText = formatDualAmount(
    breakdown.registeredPrimaryMin,
    breakdown.primaryCurrency,
    breakdown.registeredSecondaryMin,
    breakdown.secondaryCurrency
  );
  const paidText = formatDualAmount(
    breakdown.primaryPaid,
    breakdown.primaryCurrency,
    breakdown.secondaryPaid,
    breakdown.secondaryCurrency
  );

  const warningParts: string[] = [];
  if (missingPrimaryMinimum) {
    warningParts.push(
      `Solo se está aplicando ${paidText}; falta cubrir el mínimo registrado en ${breakdown.primaryCurrency} (${formatMoney(breakdown.registeredPrimaryMin, breakdown.primaryCurrency)}).`
    );
  } else if (missingSecondaryMinimum && breakdown.secondaryCurrency) {
    warningParts.push(
      `Solo se está aplicando ${paidText}; falta cubrir el mínimo registrado en ${breakdown.secondaryCurrency} (${formatMoney(breakdown.registeredSecondaryMin, breakdown.secondaryCurrency)}).`
    );
  }
  if (hasMinimumMismatch) {
    const deltaParts: string[] = [];
    if (hasPrimaryMismatch) {
      deltaParts.push(
        formatMoney(primaryMinDelta, breakdown.primaryCurrency, { signed: true })
      );
    }
    if (hasSecondaryMismatch && breakdown.secondaryCurrency) {
      deltaParts.push(
        formatMoney(secondaryMinDelta, breakdown.secondaryCurrency, { signed: true })
      );
    }
    warningParts.push(
      `Diferencia con el mínimo registrado: Colibrí tenía ${regMinText} (gastos registrados en la tarjeta este mes: ${loggedExpText}) y este pago registra ${paidText} (${deltaParts.join(" / ")}).`
    );
  }
  if (isStaleCutoff) {
    warningParts.push(
      `Corte sin actualizar: el último estado registrado es anterior al corte del día ${card?.cutOffDay ?? "del mes"}. Verifica si tu mínimo cambió o sube captura del corte actual.`
    );
  }
  if (hasSourceShortfall && sourceAccount && sourceLabel) {
    warningParts.push(
      `${sourceLabel} tiene saldo ${formatMoney(sourceAccount.currentBalance, sourceAccount.currency)} y el pago descuenta ${formatMoney(breakdown.totalDebitInSource, breakdown.sourceCurrency)}. Si en el banco tienes más saldo, conviene hacer un arqueo.`
    );
  }

  let postExecutionPrompt: string | null = null;
  if (hasMinimumMismatch) {
    postExecutionPrompt = `Tenía registrado un pago mínimo de ${regMinText} y tus gastos registrados en ${cardLabel} este mes fueron ${loggedExpText}, pero pagaste ${paidText}. ¿Quieres hacer arqueo${sourceLabel ? ` de ${sourceLabel}` : ""} o actualizar tu estado de cuenta?`;
  } else if (missingPrimaryMinimum) {
    postExecutionPrompt = `Aplicaste el mínimo en ${breakdown.secondaryCurrency ?? "USD"}, pero queda pendiente el mínimo en ${breakdown.primaryCurrency} (${formatMoney(breakdown.registeredPrimaryMin, breakdown.primaryCurrency)}). ¿También lo pagaste o quieres actualizar el corte?`;
  } else if (missingSecondaryMinimum && breakdown.secondaryCurrency) {
    postExecutionPrompt = `Aplicaste el mínimo en ${breakdown.primaryCurrency}, pero queda pendiente el mínimo en ${breakdown.secondaryCurrency} (${formatMoney(breakdown.registeredSecondaryMin, breakdown.secondaryCurrency)}). ¿También lo pagaste o quieres actualizar el corte?`;
  } else if (isStaleCutoff) {
    postExecutionPrompt = `Aplicamos el pago con los mínimos del corte anterior (${regMinText}; gastos registrados este mes: ${loggedExpText}). ¿Quieres subir la captura del corte actual o hacer arqueo para cuadrar saldos?`;
  } else if (hasSourceShortfall && sourceLabel) {
    postExecutionPrompt = `El débito de ${formatMoney(breakdown.totalDebitInSource, breakdown.sourceCurrency)} superó el saldo que tenía registrado en ${sourceLabel}. ¿Quieres hacer arqueo de ${sourceLabel} para cuadrarla con tu banco?`;
  }

  const recommendedActions: CardPaymentFollowUpAction[] = [];
  if (hasDiscrepancy) {
    if (sourceLabel) {
      recommendedActions.push({
        label: `Hacer arqueo de ${sourceLabel}`,
        prompt: `Quiero hacer arqueo de saldo de ${sourceLabel}`,
      });
    }
    if ((hasMinimumMismatch || hasPartialMinimumPocket || isStaleCutoff) && card) {
      recommendedActions.push({
        label: "Actualizar corte de tarjeta",
        href: `/finanzas?tab=tarjetas&scanCard=${card.id}`,
      });
      recommendedActions.push({
        label: `Cuadrar ${cardLabel}`,
        prompt: `Quiero actualizar el saldo actual y el pago mínimo de ${cardLabel}`,
      });
    }
  }

  const requiresConfirmationReason = hasPartialMinimumPocket
    ? "partial_pocket"
    : hasMinimumMismatch
      ? "minimum_mismatch"
      : isStaleCutoff
        ? "stale_cutoff"
        : hasSourceShortfall
          ? "source_shortfall"
          : breakdown.needsCrossCurrencyFx && !breakdown.hasExplicitFx
            ? "fx_unconfirmed"
            : null;

  const warningText = warningParts.length > 0 ? warningParts.join(" ") : null;

  const debitSummaryPart =
    breakdown.totalDebitInSource > 0 && sourceLabel
      ? ` · Débito en ${sourceLabel}: ${formatMoney(breakdown.totalDebitInSource, breakdown.sourceCurrency)}${
          breakdown.needsCrossCurrencyFx && breakdown.secondaryCurrency
            ? ` (TC ${breakdown.effectiveFxRate.toFixed(2)})`
            : ""
        }`
      : "";

  const hasRegisteredMin =
    breakdown.registeredPrimaryMin > 0 || breakdown.registeredSecondaryMin > 0;

  let auditStatus: CardPaymentAuditStatus = "matched";
  let auditTitle = "";
  let auditDetail = "";

  if (hasPartialMinimumPocket) {
    auditStatus = "partial_pocket";
    const extraPartialWarnings = warningParts.slice(1).join(" ");
    if (missingPrimaryMinimum) {
      auditTitle = `Falta cubrir el mínimo en ${breakdown.primaryCurrency} (${formatMoney(breakdown.registeredPrimaryMin, breakdown.primaryCurrency)})`;
      auditDetail = `Colibrí tiene registrado ${regMinText}, pero solo se está aplicando ${paidText}. Si pagaste ambos bolsillos, completa ${breakdown.primaryCurrency} antes de confirmar.${extraPartialWarnings ? ` ${extraPartialWarnings}` : ""}`;
    } else {
      const secCur = breakdown.secondaryCurrency ?? "USD";
      auditTitle = `Falta cubrir el mínimo en ${secCur} (${formatMoney(breakdown.registeredSecondaryMin, secCur)})`;
      auditDetail = `Colibrí tiene registrado ${regMinText}, pero solo se está aplicando ${paidText}. Si también pagaste ${secCur}, completa ese monto antes de confirmar.${extraPartialWarnings ? ` ${extraPartialWarnings}` : ""}`;
    }
  } else if (hasMinimumMismatch || isStaleCutoff || hasSourceShortfall) {
    auditStatus = "needs_reconciliation";
    auditTitle = hasMinimumMismatch
      ? "Diferencia con el mínimo registrado — conviene revisar o hacer arqueo"
      : isStaleCutoff
        ? "Corte sin actualizar — revisa el mínimo o haz arqueo"
        : "Saldo insuficiente en cuenta origen — conviene hacer arqueo";
    auditDetail = warningText ?? "";
  } else if (breakdown.needsCrossCurrencyFx && !breakdown.hasExplicitFx) {
    auditStatus = "fx_pending";
    auditTitle =
      breakdown.tier === "minimum" && hasRegisteredMin
        ? "Coincide con tu mínimo · Confirma el tipo de cambio"
        : "Confirma el tipo de cambio bancario";
    auditDetail = `Aplicando ${paidText}${debitSummaryPart} (tasa configurada ${breakdown.effectiveFxRate.toFixed(2)}; ajústala si tu banco cobró otra, ej. 7.80) · Gastos registrados en tarjeta este mes: ${loggedExpText}.`;
  } else {
    auditStatus = "matched";
    if (breakdown.tier === "minimum" && hasRegisteredMin) {
      auditTitle = `Coincide con tu mínimo registrado (${regMinText})`;
      auditDetail = `Aplicando ${paidText}${debitSummaryPart} · Gastos registrados en tarjeta este mes: ${loggedExpText} · No requiere arqueo.`;
    } else if (breakdown.tier === "full") {
      auditTitle = "Pago contado cuadrado";
      auditDetail = `Aplicando ${paidText}${debitSummaryPart} · No requiere arqueo.`;
    } else {
      auditTitle = "Abono listo para aplicar";
      auditDetail = `Aplicando ${paidText}${debitSummaryPart} · Gastos registrados en tarjeta este mes: ${loggedExpText}.`;
    }
  }

  return {
    hasDiscrepancy,
    hasMinimumMismatch,
    missingPrimaryMinimum,
    missingSecondaryMinimum,
    hasPartialMinimumPocket,
    isStaleCutoff,
    hasSourceShortfall,
    primaryMinDelta,
    secondaryMinDelta,
    auditStatus,
    auditTitle,
    auditDetail,
    requiresConfirmationReason,
    warningText,
    postExecutionPrompt,
    recommendedActions,
  };
}

function normalizeInstitutionTokens(raw: string): string[] {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !["banco", "cuenta", "ahorro", "ahorros", "tarjeta", "visa", "mastercard"].includes(w));
}

/**
 * Picks the best default liquid source account for a credit card payment:
 * 1) Same bank/institution match (e.g. Banrural Sueña Visa -> Ahorros Banrural)
 * 2) User's default liquid account
 * 3) Highest-balance active liquid account
 */
export function selectPreferredSourceAccountForCard(
  card: HydratedFinanceAccountItem,
  liquidAccounts: HydratedFinanceAccountItem[]
): HydratedFinanceAccountItem | null {
  if (liquidAccounts.length === 0) return null;
  const cardTokens = normalizeInstitutionTokens(`${card.institution} ${card.name}`);
  if (cardTokens.length > 0) {
    const sameBank = liquidAccounts.filter((acc) => {
      const accTokens = normalizeInstitutionTokens(`${acc.institution} ${acc.name}`);
      return cardTokens.some((t) => accTokens.includes(t));
    });
    if (sameBank.length > 0) {
      sameBank.sort((a, b) => b.currentBalance - a.currentBalance);
      return sameBank[0]!;
    }
  }
  const explicitDefault = liquidAccounts.find((a) => a.isDefault);
  if (explicitDefault) return explicitDefault;
  return [...liquidAccounts].sort((a, b) => b.currentBalance - a.currentBalance)[0] ?? null;
}

/**
 * Builds a complete, pre-filled `MARK_CARD_PAID` operation directly from hydrated card
 * records so proactive reminders & push deep links open an editable confirmation DraftCard
 * with ZERO LLM tokens consumed.
 */
export function buildPrefilledMinimumPaymentOperation(params: {
  card: HydratedFinanceAccountItem;
  liquidAccounts: HydratedFinanceAccountItem[];
  today: string;
  fxRates?: Record<string, number>;
}): BosqueOperation {
  const { card, liquidAccounts, today } = params;
  const preferredSource = selectPreferredSourceAccountForCard(card, liquidAccounts);
  const primaryMin = round2(Math.max(0, Number(card.minimumPayment ?? 0) || 0));
  const secondaryMin = card.secondaryCurrency
    ? round2(Math.max(0, Number(card.secondaryMinimumPayment ?? 0) || 0))
    : 0;
  const cardLabel = formatAccountDisplayName(card);

  return {
    state: primaryMin > 0 || secondaryMin > 0 ? "READY" : "MISSING_DATA",
    missing_fields: primaryMin > 0 || secondaryMin > 0 ? [] : ["paid_amount"],
    follow_up_question:
      primaryMin > 0 || secondaryMin > 0
        ? null
        : `¿Cuál fue el monto del pago mínimo de ${cardLabel}?`,
    operation_type: "FINANCE_ACCOUNT",
    confidence: "HIGH",
    human_summary: `Pago mínimo mensual de ${cardLabel}`,
    date: today,
    warnings: [],
    trade_create_data: null,
    trade_health_data: null,
    trade_reminder_data: null,
    trade_update_data: null,
    routine_data: null,
    exercise_data: null,
    work_session_data: null,
    journal_data: null,
    panic_log_data: null,
    book_note_data: null,
    calendar_event_data: null,
    word_capture_data: null,
    truth_log_data: null,
    partner_action_data: null,
    push_prefs_data: null,
    memory_save_data: null,
    finance_tx_data: null,
    finance_account_data: {
      sub_action: "MARK_CARD_PAID",
      account_ref: card.name,
      name: null,
      account_type: "credit_card",
      institution: null,
      last4: card.last4 || null,
      currency: card.currency,
      current_balance: null,
      credit_limit: null,
      available_credit: null,
      statement_balance: null,
      minimum_payment: null,
      secondary_currency: null,
      secondary_balance: null,
      secondary_available_credit: null,
      secondary_statement_balance: null,
      secondary_minimum_payment: null,
      cut_off_day: null,
      payment_due_day: null,
      reminder_days_before: null,
      cut_off_reminder_enabled: null,
      payment_tier: "minimum",
      paid_amount: primaryMin > 0 ? primaryMin : null,
      secondary_paid_amount: secondaryMin > 0 ? secondaryMin : null,
      fx_rate: null,
      secondary_source_amount: null,
      from_account_ref: preferredSource ? preferredSource.name : null,
      notes: null,
    },
    finance_recurring_data: null,
    finance_investment_data: null,
    finance_debt_data: null,
    finance_receivable_data: null,
    responsibility_data: null,
  };
}
