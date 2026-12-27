import {
  formatAccountDisplayName,
  type FinanceOverviewPayload,
  type IncomeAllocationPlan,
  type IncomeAllocationStep,
} from "../types";
import { convertAmountBetweenCurrencies, round2 } from "./billing-cycle";
import { simulateIncomeAllocation } from "./stewardship-engine";

export const INCOME_AUTOPILOT_MIN_THRESHOLD_BASE = 200;

export type AutopilotExecutionMode = "execute" | "reserve";

export interface IncomeAutopilotStep extends IncomeAllocationStep {
  executionMode: AutopilotExecutionMode;
  defaultSelected: boolean;
  nativeCurrency: string;
  nativeAmount: number;
  cardPaymentTier?: "minimum" | "full" | "custom";
  targetDisplayName?: string;
}

export interface IncomeAutopilotPlan {
  incomingAmountInBase: number;
  baseCurrency: string;
  givingPctApplied: number;
  sourceAccountId: string | null;
  steps: IncomeAutopilotStep[];
  executableSteps: IncomeAutopilotStep[];
  reserveSteps: IncomeAutopilotStep[];
  totalAllocatedInBase: number;
  totalExecutableInBase: number;
  totalReservedInBase: number;
  unallocatedRemainderInBase: number;
  rawPlan: IncomeAllocationPlan;
}

/**
 * Pure deterministic Income Autopilot planner.
 * Classifies every waterfall allocation step from `simulateIncomeAllocation()` into:
 * - `execute`: actionable financial transactions (giving, credit card payments,
 *   person debt payments, fixed recurring bills) with exact target currency conversion.
 * - `reserve`: amounts that stay earmarked in the user's liquid account (essential floor,
 *   unbilled variable recurring estimates, emergency fund, investment surplus).
 */
export function buildIncomeAutopilotPlan(params: {
  overview: FinanceOverviewPayload;
  incomeAmountInBase: number;
  sourceAccountId?: string | null;
  includeGiving?: boolean;
  givingPctOverride?: number;
  isSaasCustomer?: boolean;
}): IncomeAutopilotPlan {
  const { overview } = params;
  const isSaasCustomer = Boolean(params.isSaasCustomer);
  const baseCur = overview.preferences.base_currency || "GTQ";
  const fx = overview.preferences.fx_rates ?? { USD: 7.75 };
  const safeAmount = round2(Math.max(0, Number(params.incomeAmountInBase) || 0));

  const includeGiving = params.includeGiving !== false;
  const rawPlan = simulateIncomeAllocation(overview, safeAmount, {
    isNewIncome: includeGiving,
    givingPctOverride: params.givingPctOverride,
    isSaasCustomer,
  });

  const accountById = new Map(overview.accounts.map((a) => [a.id, a]));
  const debtById = new Map(overview.debts.map((d) => [d.id, d]));
  const recById = new Map(overview.recurring.map((r) => [r.id, r]));

  const defaultLiquidId =
    params.sourceAccountId && accountById.has(params.sourceAccountId)
      ? params.sourceAccountId
      : overview.accounts.find(
          (a) =>
            a.is_default &&
            (a.account_type === "checking" ||
              a.account_type === "savings" ||
              a.account_type === "cash")
        )?.id ??
        overview.accounts.find(
          (a) =>
            a.account_type === "checking" ||
            a.account_type === "savings" ||
            a.account_type === "cash"
        )?.id ??
        null;

  const steps: IncomeAutopilotStep[] = rawPlan.steps.map((step) => {
    if (step.bucket === "giving") {
      return {
        ...step,
        executionMode: "execute",
        defaultSelected: true,
        nativeCurrency: baseCur,
        nativeAmount: step.allocatedInBase,
        targetDisplayName: isSaasCustomer
          ? "Apartado configurado"
          : "Diezmo y generosidad",
      };
    }

    if (step.targetKind === "card" && step.targetId) {
      const card = accountById.get(step.targetId);
      const cardCur = card?.currency ?? baseCur;
      const nativeAmount = convertAmountBetweenCurrencies(
        step.allocatedInBase,
        baseCur,
        cardCur,
        baseCur,
        fx
      );
      const cardPaymentTier: "minimum" | "full" | "custom" =
        step.bucket === "card_minimum"
          ? "minimum"
          : step.bucket === "card_contado"
            ? "full"
            : "custom";
      return {
        ...step,
        executionMode: "execute",
        defaultSelected: true,
        nativeCurrency: cardCur,
        nativeAmount,
        cardPaymentTier,
        targetDisplayName: card ? formatAccountDisplayName(card) : step.label,
      };
    }

    if (step.targetKind === "debt" && step.targetId) {
      const debt = debtById.get(step.targetId);
      const debtCur = debt?.currency ?? baseCur;
      const converted = convertAmountBetweenCurrencies(
        step.allocatedInBase,
        baseCur,
        debtCur,
        baseCur,
        fx
      );
      const cappedNative = debt
        ? round2(Math.min(debt.remaining_balance, converted))
        : converted;
      return {
        ...step,
        executionMode: "execute",
        defaultSelected: true,
        nativeCurrency: debtCur,
        nativeAmount: cappedNative,
        targetDisplayName: debt ? `${debt.creditor} (${debt.title})` : step.label,
      };
    }

    if (step.targetKind === "recurring" && step.targetId) {
      const rec = recById.get(step.targetId);
      const isVar = Boolean(rec && (rec.isVariable || rec.amount_mode === "variable"));
      const recCur = rec?.currency ?? baseCur;
      const nativeAmount = rec
        ? round2(rec.effectiveAmount > 0 ? rec.effectiveAmount : convertAmountBetweenCurrencies(step.allocatedInBase, baseCur, recCur, baseCur, fx))
        : step.allocatedInBase;

      // Variable recurring bills stay reserved until the real monthly invoice arrives
      if (isVar) {
        return {
          ...step,
          executionMode: "reserve",
          defaultSelected: false,
          nativeCurrency: recCur,
          nativeAmount,
          targetDisplayName: rec?.name ?? step.label,
        };
      }

      return {
        ...step,
        executionMode: "execute",
        defaultSelected: true,
        nativeCurrency: recCur,
        nativeAmount,
        targetDisplayName: rec?.name ?? step.label,
      };
    }

    // Reserve, emergency fund, ETF/options surplus stay earmarked in liquid cash
    return {
      ...step,
      executionMode: "reserve",
      defaultSelected: false,
      nativeCurrency: baseCur,
      nativeAmount: step.allocatedInBase,
    };
  });

  const executableSteps = steps.filter((s) => s.executionMode === "execute");
  const reserveSteps = steps.filter((s) => s.executionMode === "reserve");

  const totalExecutableInBase = round2(
    executableSteps.reduce((sum, s) => sum + s.allocatedInBase, 0)
  );
  const totalReservedInBase = round2(
    reserveSteps.reduce((sum, s) => sum + s.allocatedInBase, 0)
  );

  return {
    incomingAmountInBase: safeAmount,
    baseCurrency: baseCur,
    givingPctApplied: rawPlan.givingPctApplied,
    sourceAccountId: defaultLiquidId,
    steps,
    executableSteps,
    reserveSteps,
    totalAllocatedInBase: rawPlan.totalAllocatedInBase,
    totalExecutableInBase,
    totalReservedInBase,
    unallocatedRemainderInBase: rawPlan.unallocatedRemainderInBase,
    rawPlan,
  };
}

export interface AutopilotSelectionSummary {
  selectedCount: number;
  selectedTotalInBase: number;
  remainingInAccountInBase: number;
  exceedsIncoming: boolean;
}

/**
 * Computes live totals for the user's current checkbox selection and edited amounts.
 */
export function computeAutopilotSelectionSummary(
  items: Array<{ selected: boolean; amountInBase: number }>,
  incomingAmountInBase: number
): AutopilotSelectionSummary {
  let selectedCount = 0;
  let selectedTotalInBase = 0;

  for (const item of items) {
    if (!item.selected) continue;
    const amt = Math.max(0, Number(item.amountInBase) || 0);
    if (amt <= 0) continue;
    selectedCount += 1;
    selectedTotalInBase = round2(selectedTotalInBase + amt);
  }

  const remainingInAccountInBase = round2(incomingAmountInBase - selectedTotalInBase);
  return {
    selectedCount,
    selectedTotalInBase,
    remainingInAccountInBase,
    exceedsIncoming: remainingInAccountInBase < -0.01,
  };
}
