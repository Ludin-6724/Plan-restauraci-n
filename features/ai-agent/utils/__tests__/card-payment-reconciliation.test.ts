import { describe, expect, it } from "vitest";
import {
  buildPrefilledMinimumPaymentOperation,
  evaluateCardPaymentDiscrepancy,
  resolveCardPaymentBreakdown,
  selectPreferredSourceAccountForCard,
} from "../card-payment-reconciliation";
import type { HydratedFinanceAccountItem } from "../../types/bosque-operations";

const banruralCard: HydratedFinanceAccountItem = {
  id: "284cbc3b-360f-448e-b68f-0a1f08f513d1",
  name: "Banrural Sueña Visa",
  accountType: "credit_card",
  institution: "Banrural",
  last4: "",
  currency: "GTQ",
  currentBalance: 4703.38,
  secondaryCurrency: "USD",
  secondaryBalance: 244.79,
  secondaryStatementBalance: 244.79,
  secondaryMinimumPayment: 25,
  creditLimit: 6400,
  statementBalance: 4703.38,
  minimumPayment: 645,
  cutOffDay: 5,
  paymentDueDay: 31,
  nextDueDate: "2026-12-31",
  daysUntilDue: 2,
  isPaidThisCycle: false,
  isMinimumPaidThisCycle: false,
  needsFreshStatementCapture: false,
  monthExpensesPrimary: 180,
  monthExpensesSecondary: 12.5,
  reminderDaysBefore: [5, 2, 0],
  isDefault: false,
};

const ahorrosBanrural: HydratedFinanceAccountItem = {
  id: "a90e9be9-35fb-4585-8521-70739ac32f7e",
  name: "Ahorros Banrural",
  accountType: "savings",
  institution: "Banrural",
  last4: "",
  currency: "GTQ",
  currentBalance: 4290.65,
  creditLimit: null,
  statementBalance: null,
  minimumPayment: null,
  cutOffDay: null,
  paymentDueDay: null,
  nextDueDate: null,
  daysUntilDue: null,
  isPaidThisCycle: false,
  isDefault: false,
};

const monetariaBi: HydratedFinanceAccountItem = {
  id: "1e6ec4d4-c181-4a25-8b78-abdc3ab16bcf",
  name: "Monetaria BI",
  accountType: "checking",
  institution: "Banco Industrial",
  last4: "",
  currency: "GTQ",
  currentBalance: 7500,
  creditLimit: null,
  statementBalance: null,
  minimumPayment: null,
  cutOffDay: null,
  paymentDueDay: null,
  nextDueDate: null,
  daysUntilDue: null,
  isPaidThisCycle: false,
  isDefault: true,
};

describe("card-payment-reconciliation", () => {
  it("computes exact bank-converted total debit with FX override 7.80 (Q645 + $25 -> Q840)", () => {
    const breakdown = resolveCardPaymentBreakdown({
      data: {
        sub_action: "MARK_CARD_PAID",
        payment_tier: "minimum",
        paid_amount: 645,
        secondary_paid_amount: 25,
        fx_rate: 7.8,
      },
      card: banruralCard,
      sourceAccount: ahorrosBanrural,
      baseCurrency: "GTQ",
      fxRates: { USD: 7.75 },
    });

    expect(breakdown.primaryPaid).toBe(645);
    expect(breakdown.secondaryPaid).toBe(25);
    expect(breakdown.needsCrossCurrencyFx).toBe(true);
    expect(breakdown.hasExplicitFx).toBe(true);
    expect(breakdown.effectiveFxRate).toBe(7.8);
    expect(breakdown.secondaryDebitInSource).toBe(195);
    expect(breakdown.totalDebitInSource).toBe(840);

    const discrepancy = evaluateCardPaymentDiscrepancy({
      breakdown,
      card: banruralCard,
      sourceAccount: ahorrosBanrural,
    });
    expect(discrepancy.hasDiscrepancy).toBe(false);
    expect(discrepancy.hasPartialMinimumPocket).toBe(false);
    expect(discrepancy.auditStatus).toBe("matched");
    expect(discrepancy.auditTitle).toContain("Coincide con tu mínimo registrado");
    expect(discrepancy.auditDetail).toContain("Q840.00");
    expect(discrepancy.auditDetail).toContain("No requiere arqueo");
    expect(discrepancy.requiresConfirmationReason).toBeNull();
    expect(discrepancy.postExecutionPrompt).toBeNull();
  });

  it("flags fx_unconfirmed when cross-currency USD-from-GTQ payment omits FX rate", () => {
    const breakdown = resolveCardPaymentBreakdown({
      data: {
        sub_action: "MARK_CARD_PAID",
        payment_tier: "minimum",
        paid_amount: 645,
        secondary_paid_amount: 25,
      },
      card: banruralCard,
      sourceAccount: ahorrosBanrural,
      baseCurrency: "GTQ",
      fxRates: { USD: 7.75 },
    });

    expect(breakdown.hasExplicitFx).toBe(false);
    expect(breakdown.effectiveFxRate).toBe(7.75);
    expect(breakdown.secondaryDebitInSource).toBe(193.75);
    expect(breakdown.totalDebitInSource).toBe(838.75);

    const discrepancy = evaluateCardPaymentDiscrepancy({
      breakdown,
      card: banruralCard,
      sourceAccount: ahorrosBanrural,
    });
    expect(discrepancy.hasDiscrepancy).toBe(false);
    expect(discrepancy.auditStatus).toBe("fx_pending");
    expect(discrepancy.auditTitle).toContain("Confirma el tipo de cambio");
    expect(discrepancy.auditDetail).toContain("7.75");
    expect(discrepancy.requiresConfirmationReason).toBe("fx_unconfirmed");
  });

  it("detects registered minimum mismatch, surfaces logged monthly card expenses, and proposes Arqueo actions", () => {
    const breakdown = resolveCardPaymentBreakdown({
      data: {
        sub_action: "MARK_CARD_PAID",
        payment_tier: "minimum",
        paid_amount: 720,
        secondary_paid_amount: 35,
        fx_rate: 7.8,
      },
      card: banruralCard,
      sourceAccount: ahorrosBanrural,
      baseCurrency: "GTQ",
      fxRates: { USD: 7.75 },
    });

    const discrepancy = evaluateCardPaymentDiscrepancy({
      breakdown,
      card: banruralCard,
      sourceAccount: ahorrosBanrural,
    });

    expect(discrepancy.hasDiscrepancy).toBe(true);
    expect(discrepancy.hasMinimumMismatch).toBe(true);
    expect(discrepancy.auditStatus).toBe("needs_reconciliation");
    expect(discrepancy.auditTitle).toContain("Diferencia con el mínimo registrado");
    expect(discrepancy.auditDetail).toContain("Q645.00 + $25.00");
    expect(discrepancy.primaryMinDelta).toBe(75);
    expect(discrepancy.secondaryMinDelta).toBe(10);
    expect(discrepancy.requiresConfirmationReason).toBe("minimum_mismatch");
    expect(discrepancy.warningText).toContain("Q645.00 + $25.00");
    expect(discrepancy.warningText).toContain("Q180.00 + $12.50");
    expect(discrepancy.postExecutionPrompt).toContain("¿Quieres hacer arqueo");
    expect(discrepancy.recommendedActions.map((a) => a.label)).toEqual([
      "Hacer arqueo de Ahorros Banrural",
      "Actualizar corte de tarjeta",
      "Cuadrar Banrural Sueña Visa",
    ]);
  });

  it("detects stale cut-off capture and source account balance shortfall", () => {
    const staleCard: HydratedFinanceAccountItem = {
      ...banruralCard,
      needsFreshStatementCapture: true,
    };
    const lowBalanceSavings: HydratedFinanceAccountItem = {
      ...ahorrosBanrural,
      currentBalance: 500,
    };

    const breakdown = resolveCardPaymentBreakdown({
      data: {
        sub_action: "MARK_CARD_PAID",
        payment_tier: "minimum",
        paid_amount: 645,
        secondary_paid_amount: 25,
        fx_rate: 7.8,
      },
      card: staleCard,
      sourceAccount: lowBalanceSavings,
      baseCurrency: "GTQ",
      fxRates: { USD: 7.75 },
    });

    const discrepancy = evaluateCardPaymentDiscrepancy({
      breakdown,
      card: staleCard,
      sourceAccount: lowBalanceSavings,
    });

    expect(discrepancy.hasDiscrepancy).toBe(true);
    expect(discrepancy.isStaleCutoff).toBe(true);
    expect(discrepancy.hasSourceShortfall).toBe(true);
    expect(discrepancy.auditStatus).toBe("needs_reconciliation");
    expect(discrepancy.auditTitle).toContain("Corte sin actualizar");
    expect(discrepancy.requiresConfirmationReason).toBe("stale_cutoff");
    expect(discrepancy.warningText).toContain("Corte sin actualizar");
    expect(discrepancy.warningText).toContain("Q500.00");
    expect(discrepancy.recommendedActions.some((a) => a.href?.includes("scanCard="))).toBe(true);
  });

  it("prefers same-institution savings account and builds a complete zero-token minimum DraftCard operation", () => {
    const preferred = selectPreferredSourceAccountForCard(banruralCard, [
      monetariaBi,
      ahorrosBanrural,
    ]);
    expect(preferred?.id).toBe(ahorrosBanrural.id);

    const op = buildPrefilledMinimumPaymentOperation({
      card: banruralCard,
      liquidAccounts: [monetariaBi, ahorrosBanrural],
      today: "2026-12-29",
      fxRates: { USD: 7.75 },
    });

    expect(op.operation_type).toBe("FINANCE_ACCOUNT");
    expect(op.state).toBe("READY");
    expect(op.finance_account_data?.sub_action).toBe("MARK_CARD_PAID");
    expect(op.finance_account_data?.payment_tier).toBe("minimum");
    expect(op.finance_account_data?.paid_amount).toBe(645);
    expect(op.finance_account_data?.secondary_paid_amount).toBe(25);
    expect(op.finance_account_data?.from_account_ref).toBe("Ahorros Banrural");
  });

  it("flags partial_pocket when only USD or only GTQ minimum is paid on a bimonetary card", () => {
    const missingGtqBreakdown = resolveCardPaymentBreakdown({
      data: {
        sub_action: "MARK_CARD_PAID",
        payment_tier: "minimum",
        paid_amount: null,
        secondary_paid_amount: 25,
        fx_rate: 7.8,
        secondary_source_amount: 195,
      },
      card: banruralCard,
      sourceAccount: ahorrosBanrural,
      baseCurrency: "GTQ",
      fxRates: { USD: 7.75 },
    });

    const missingGtqAudit = evaluateCardPaymentDiscrepancy({
      breakdown: missingGtqBreakdown,
      card: banruralCard,
      sourceAccount: ahorrosBanrural,
    });
    expect(missingGtqAudit.hasDiscrepancy).toBe(true);
    expect(missingGtqAudit.missingPrimaryMinimum).toBe(true);
    expect(missingGtqAudit.missingSecondaryMinimum).toBe(false);
    expect(missingGtqAudit.hasPartialMinimumPocket).toBe(true);
    expect(missingGtqAudit.requiresConfirmationReason).toBe("partial_pocket");
    expect(missingGtqAudit.auditStatus).toBe("partial_pocket");
    expect(missingGtqAudit.auditTitle).toContain("Falta cubrir el mínimo en GTQ (Q645.00)");
    expect(missingGtqAudit.auditDetail).toContain("Q645.00 + $25.00");
    expect(missingGtqAudit.postExecutionPrompt).toContain("GTQ (Q645.00)");

    const missingUsdBreakdown = resolveCardPaymentBreakdown({
      data: {
        sub_action: "MARK_CARD_PAID",
        payment_tier: "minimum",
        paid_amount: 645,
        secondary_paid_amount: null,
      },
      card: banruralCard,
      sourceAccount: ahorrosBanrural,
      baseCurrency: "GTQ",
      fxRates: { USD: 7.75 },
    });

    const missingUsdAudit = evaluateCardPaymentDiscrepancy({
      breakdown: missingUsdBreakdown,
      card: banruralCard,
      sourceAccount: ahorrosBanrural,
    });
    expect(missingUsdAudit.hasDiscrepancy).toBe(true);
    expect(missingUsdAudit.missingPrimaryMinimum).toBe(false);
    expect(missingUsdAudit.missingSecondaryMinimum).toBe(true);
    expect(missingUsdAudit.hasPartialMinimumPocket).toBe(true);
    expect(missingUsdAudit.requiresConfirmationReason).toBe("partial_pocket");
    expect(missingUsdAudit.auditStatus).toBe("partial_pocket");
    expect(missingUsdAudit.auditTitle).toContain("Falta cubrir el mínimo en USD ($25.00)");
  });
});
