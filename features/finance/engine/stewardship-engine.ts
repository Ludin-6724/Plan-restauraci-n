import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceOverviewPayload,
  type IncomeAllocationPlan,
  type IncomeAllocationStep,
  type PriorityPaymentItem,
  type SpendGuardResult,
  type SpendGuardVerdict,
  type StewardshipInvestingGate,
  type StewardshipSnapshot,
  type StewardshipStageCode,
  type StewardshipStageMeta,
} from "../types";
import { convertToBaseCurrency, round2 } from "./billing-cycle";

export const STEWARDSHIP_STAGES: Record<StewardshipStageCode, StewardshipStageMeta> = {
  CRISIS_STABILIZATION: {
    code: "CRISIS_STABILIZATION",
    stageNumber: 1,
    title: "Etapa 1 · Estabilización y Oxígeno",
    shortTitle: "Estabilización",
    goalSummary:
      "Cubrir necesidades básicas y mínimos de tarjetas sin caer en mora, salir de sobregiros y proteger tus herramientas productivas.",
  },
  CARD_ELIMINATION: {
    code: "CARD_ELIMINATION",
    stageNumber: 2,
    title: "Etapa 2 · Apagar Tarjetas de Crédito",
    shortTitle: "Cero Tarjetas",
    goalSummary:
      "Liquidar el 100% de las tarjetas de crédito para cortar intereses altos (45–60% anual) y liberar flujo mensual permanente.",
  },
  PEOPLE_DEBTS: {
    code: "PEOPLE_DEBTS",
    stageNumber: 3,
    title: "Etapa 3 · Honrar Deudas con Personas",
    shortTitle: "Honrar Personas",
    goalSummary:
      "Cumplir acuerdos mensuales con integridad y aplicar bola de nieve de menor a mayor hasta quedar completamente libre de deudas.",
  },
  EMERGENCY_BUFFER: {
    code: "EMERGENCY_BUFFER",
    stageNumber: 4,
    title: "Etapa 4 · Fondo de Tranquilidad",
    shortTitle: "Fondo Emergencia",
    goalSummary:
      "Construir 3 a 6 meses de gastos esenciales en líquido para que ingresos variables por proyectos nunca te devuelvan a la deuda.",
  },
  WEALTH_BUILDING: {
    code: "WEALTH_BUILDING",
    stageNumber: 5,
    title: "Etapa 5 · Inversión Patrimonial Base",
    shortTitle: "Inversión ETFs",
    goalSummary:
      "Hacer crecer tu patrimonio con interés compuesto en ETFs y acciones sólidas antes de asignar capital a derivados.",
  },
  OPTIONS_TRADING_READY: {
    code: "OPTIONS_TRADING_READY",
    stageNumber: 6,
    title: "Etapa 6 · Libertad y Opciones Disciplinadas",
    shortTitle: "Opciones / Libertad",
    goalSummary:
      "Deudas en cero, fondo de tranquilidad completo e inversión base activa: habilitado para asignar máx. 10% del excedente a opciones.",
  },
};

export const STEWARDSHIP_STAGE_ORDER: StewardshipStageMeta[] = [
  STEWARDSHIP_STAGES.CRISIS_STABILIZATION,
  STEWARDSHIP_STAGES.CARD_ELIMINATION,
  STEWARDSHIP_STAGES.PEOPLE_DEBTS,
  STEWARDSHIP_STAGES.EMERGENCY_BUFFER,
  STEWARDSHIP_STAGES.WEALTH_BUILDING,
  STEWARDSHIP_STAGES.OPTIONS_TRADING_READY,
];

const SAAS_STAGE_6: StewardshipStageMeta = {
  code: "OPTIONS_TRADING_READY",
  stageNumber: 6,
  title: "Etapa 6 · Libertad Financiera y Patrimonio",
  shortTitle: "Libertad",
  goalSummary:
    "Deudas en cero, fondo de tranquilidad completo e inversión base activa: enfocado en hacer crecer patrimonio y flujo libre sostenible.",
};

const SAAS_STAGE_4: StewardshipStageMeta = {
  ...STEWARDSHIP_STAGES.EMERGENCY_BUFFER,
  goalSummary:
    "Construir 3 a 6 meses de gastos esenciales en líquido para que imprevistos o meses bajos nunca te devuelvan a la deuda.",
};

const SAAS_STAGE_5: StewardshipStageMeta = {
  ...STEWARDSHIP_STAGES.WEALTH_BUILDING,
  shortTitle: "Inversión Base",
  goalSummary:
    "Hacer crecer tu patrimonio con interés compuesto en ahorro productivo, inversiones o activos que generen rendimiento.",
};

/** Returns customer-facing stage metadata free of owner-only Bosque/trading references. */
export function getStewardshipStageForAudience(
  stage: StewardshipStageMeta,
  isSaasCustomer: boolean
): StewardshipStageMeta {
  if (!isSaasCustomer) return stage;
  if (stage.code === "OPTIONS_TRADING_READY") return SAAS_STAGE_6;
  if (stage.code === "EMERGENCY_BUFFER") return SAAS_STAGE_4;
  if (stage.code === "WEALTH_BUILDING") return SAAS_STAGE_5;
  return stage;
}

export function getStewardshipStageOrder(
  isSaasCustomer: boolean
): StewardshipStageMeta[] {
  return STEWARDSHIP_STAGE_ORDER.map((s) =>
    getStewardshipStageForAudience(s, isSaasCustomer)
  );
}

function cardOverlimitInBase(
  card: FinanceOverviewPayload["accounts"][number],
  baseCur: string,
  fxRates: Record<string, number>
): number {
  let total = 0;
  if (
    card.available_credit !== null &&
    card.available_credit !== undefined &&
    card.available_credit < 0
  ) {
    total += convertToBaseCurrency(
      Math.abs(card.available_credit),
      card.currency,
      baseCur,
      fxRates
    ).amountInBase;
  }
  if (
    card.secondary_currency &&
    card.secondary_available_credit !== null &&
    card.secondary_available_credit !== undefined &&
    card.secondary_available_credit < 0
  ) {
    // Avoid double-counting when secondary available is explicitly a shared-limit equivalent
    // (only add secondary over-limit when card has NO credit_limit or primary wasn't negative)
    if (card.available_credit === null || card.available_credit === undefined || card.available_credit >= 0) {
      total += convertToBaseCurrency(
        Math.abs(card.secondary_available_credit),
        card.secondary_currency,
        baseCur,
        fxRates
      ).amountInBase;
    } else if (!card.credit_limit) {
      total += convertToBaseCurrency(
        Math.abs(card.secondary_available_credit),
        card.secondary_currency,
        baseCur,
        fxRates
      ).amountInBase;
    }
  }
  return round2(total);
}

function cardMinimumInBase(
  card: FinanceOverviewPayload["accounts"][number],
  baseCur: string,
  fxRates: Record<string, number>
): number {
  const pMin = card.cycle?.minimumDueEstimate ?? card.minimum_payment ?? 0;
  const sMin = card.secondary_currency
    ? card.cycle?.secondaryMinimumDueEstimate ?? card.secondary_minimum_payment ?? 0
    : 0;
  const pBase =
    pMin > 0 ? convertToBaseCurrency(pMin, card.currency, baseCur, fxRates).amountInBase : 0;
  const sBase =
    card.secondary_currency && sMin > 0
      ? convertToBaseCurrency(sMin, card.secondary_currency, baseCur, fxRates).amountInBase
      : 0;
  return round2(pBase + sBase);
}

function cardContadoInBase(
  card: FinanceOverviewPayload["accounts"][number],
  baseCur: string,
  fxRates: Record<string, number>
): number {
  const pCont = card.cycle?.amountDueEstimate ?? card.statement_balance ?? card.current_balance;
  const sCont = card.secondary_currency
    ? card.cycle?.secondaryAmountDueEstimate ??
      card.secondary_statement_balance ??
      card.secondary_balance ??
      0
    : 0;
  const pBase =
    pCont > 0 ? convertToBaseCurrency(pCont, card.currency, baseCur, fxRates).amountInBase : 0;
  const sBase =
    card.secondary_currency && sCont > 0
      ? convertToBaseCurrency(sCont, card.secondary_currency, baseCur, fxRates).amountInBase
      : 0;
  return round2(pBase + sBase);
}

/**
 * Pure deterministic Financial Stewardship diagnostic.
 * Computes the exact 6-stage position, prioritized payment queue, 14-day obligations,
 * and investing/options discipline gates with zero LLM guessing.
 */
export function computeStewardshipSnapshot(
  overview: FinanceOverviewPayload,
  options?: { isSaasCustomer?: boolean }
): StewardshipSnapshot {
  const isSaasCustomer = Boolean(options?.isSaasCustomer);
  const prefs = overview.preferences;
  const baseCur = prefs.base_currency || "GTQ";
  const fx = prefs.fx_rates ?? { USD: 7.75 };

  const monthlyEssential = round2(Math.max(0, prefs.monthly_essential_expenses ?? 2500));
  const emergencyMonths = Math.max(1, Math.min(24, prefs.emergency_fund_months ?? 3));
  const defaultGivingPct = isSaasCustomer ? 0 : 10;
  const givingPct = round2(Math.max(0, Math.min(50, prefs.giving_pct ?? defaultGivingPct)));

  // Half-month liquid floor ("oxygen reserve") required to exit crisis stabilization
  const essentialReserveTargetInBase = round2(monthlyEssential * 0.5);
  const emergencyFundTargetInBase = round2(monthlyEssential * emergencyMonths);

  const liquidAssetsInBase = round2(overview.summary.liquidAssetsInBase);
  const totalCardDebtInBase = round2(overview.summary.totalCardDebtInBase);
  const totalGeneralDebtInBase = round2(overview.summary.totalGeneralDebtInBase);
  const totalDebtInBase = round2(overview.summary.totalDebtInBase);

  const activeCards = overview.accounts.filter(
    (a) => a.is_active && a.account_type === "credit_card"
  );
  const activeDebts = overview.debts.filter(
    (d) => d.status === "active" && d.remaining_balance > 0.01
  );
  const activeRecurringOut = overview.recurring.filter(
    (r) => r.status === "active" && r.kind !== "income"
  );

  const hasOverLimitCards = activeCards.some(
    (c) =>
      (c.available_credit !== null &&
        c.available_credit !== undefined &&
        c.available_credit <= 0) ||
      (Boolean(c.secondary_currency) &&
        c.secondary_available_credit !== null &&
        c.secondary_available_credit !== undefined &&
        c.secondary_available_credit <= 0) ||
      (c.cycle?.utilizationPct !== null &&
        c.cycle?.utilizationPct !== undefined &&
        c.cycle.utilizationPct >= 100)
  );

  let unpaidCardMinimums30dInBase = 0;
  let unpaidCardContado30dInBase = 0;
  let urgentMinimums14dInBase = 0;

  for (const card of activeCards) {
    if (card.cycle?.isPaidThisCycle) continue;
    const minBase = cardMinimumInBase(card, baseCur, fx);
    const contadoBase = cardContadoInBase(card, baseCur, fx);
    const days = card.cycle?.daysUntilDue ?? 30;
    if (!card.cycle?.isMinimumPaidThisCycle && minBase > 0) {
      unpaidCardMinimums30dInBase += minBase;
      if (days <= 14) urgentMinimums14dInBase += minBase;
    }
    if (contadoBase > 0) {
      unpaidCardContado30dInBase += contadoBase;
    }
  }
  unpaidCardMinimums30dInBase = round2(unpaidCardMinimums30dInBase);
  unpaidCardContado30dInBase = round2(unpaidCardContado30dInBase);

  const urgentRecurring14dInBase = round2(
    activeRecurringOut
      .filter((r) => r.daysUntilDue <= 14)
      .reduce((sum, r) => sum + Math.max(0, r.amountInBase), 0)
  );
  const urgentDebts14dInBase = round2(
    activeDebts
      .filter((d) => d.daysUntilDue !== null && d.daysUntilDue <= 14)
      .reduce((sum, d) => {
        const dueAmt =
          d.monthly_payment && d.monthly_payment < d.remaining_balance
            ? convertToBaseCurrency(d.monthly_payment, d.currency, baseCur, fx).amountInBase
            : d.remainingInBase;
        return sum + Math.max(0, dueAmt);
      }, 0)
  );

  const obligations14dInBase = round2(
    urgentMinimums14dInBase + urgentRecurring14dInBase + urgentDebts14dInBase
  );
  const freeCashAbove14dInBase = round2(liquidAssetsInBase - obligations14dInBase);

  // Build deterministic priority queue
  const priorityQueue: PriorityPaymentItem[] = [];
  let rank = 1;

  // 1. Unpaid credit card minimums (sorted by urgency)
  const cardsByDue = [...activeCards].sort(
    (a, b) => (a.cycle?.daysUntilDue ?? 99) - (b.cycle?.daysUntilDue ?? 99)
  );
  for (const card of cardsByDue) {
    if (card.cycle?.isPaidThisCycle || card.cycle?.isMinimumPaidThisCycle) continue;
    const minBase = cardMinimumInBase(card, baseCur, fx);
    if (minBase <= 0) continue;
    priorityQueue.push({
      id: `card-min:${card.id}`,
      rank: rank++,
      bucket: "card_minimum",
      targetKind: "card",
      targetId: card.id,
      label: `Pago mínimo · ${formatAccountDisplayName(card)}`,
      amountInBase: minBase,
      dueDate: card.cycle?.nextDueDate ?? null,
      daysUntil: card.cycle?.daysUntilDue ?? null,
      reason: "Evita mora e intereses punitorios (prioridad #1 para proteger tu historial).",
    });
  }

  // 2. Over-limit deficits on credit cards
  for (const card of cardsByDue) {
    const overBase = cardOverlimitInBase(card, baseCur, fx);
    if (overBase <= 0) continue;
    priorityQueue.push({
      id: `card-overlimit:${card.id}`,
      rank: rank++,
      bucket: "card_overlimit",
      targetKind: "card",
      targetId: card.id,
      label: `Cubrir sobregiro · ${formatAccountDisplayName(card)}`,
      amountInBase: overBase,
      dueDate: card.cycle?.nextDueDate ?? null,
      daysUntil: card.cycle?.daysUntilDue ?? null,
      reason: "Elimina comisión por sobregiro y detiene bloqueo de la tarjeta.",
    });
  }

  // 3. Urgent recurring commitments (<= 14 days)
  for (const rec of activeRecurringOut.filter((r) => r.daysUntilDue <= 14)) {
    const isVar = rec.isVariable || rec.amount_mode === "variable";
    const missingVarEstimate = isVar && rec.amountInBase <= 0;
    priorityQueue.push({
      id: `rec:${rec.id}`,
      rank: rank++,
      bucket: "recurring_essential",
      targetKind: "recurring",
      targetId: rec.id,
      label: isVar ? `Servicio variable · ${rec.name}` : `Compromiso fijo · ${rec.name}`,
      amountInBase: rec.amountInBase,
      dueDate: rec.next_due_date,
      daysUntil: rec.daysUntilDue,
      reason: missingVarEstimate
        ? rec.daysUntilDue <= 0
          ? "Vence hoy — gasto variable pendiente de confirmar cuánto salió este mes."
          : `Vence en ${rec.daysUntilDue} días — recordatorio variable pendiente de monto.`
        : rec.daysUntilDue <= 0
          ? "Vence hoy — verifica si es indispensable para producir ingresos o si conviene pausarla."
          : `Vence en ${rec.daysUntilDue} días — confirma si es esencial para generar ingresos.`,
    });
  }

  // 4. Agreed monthly installments with people (keeping your word)
  const debtsWithInstallments = activeDebts
    .filter((d) => d.monthly_payment && d.monthly_payment > 0)
    .sort((a, b) => a.remainingInBase - b.remainingInBase);
  for (const debt of debtsWithInstallments) {
    const instNative = Math.min(debt.monthly_payment!, debt.remaining_balance);
    const instBase = convertToBaseCurrency(instNative, debt.currency, baseCur, fx).amountInBase;
    priorityQueue.push({
      id: `debt-inst:${debt.id}`,
      rank: rank++,
      bucket: "person_installment",
      targetKind: "debt",
      targetId: debt.id,
      label: `Cuota acordada · ${debt.creditor}`,
      amountInBase: instBase,
      dueDate: debt.due_date,
      daysUntil: debt.daysUntilDue,
      reason: `Honra el acuerdo mensual (${debt.title}) y protege tu palabra.`,
    });
  }

  // 5. Remaining Pago Contado on credit cards (to stop revolving interest)
  const cardsBySmallestBalance = [...activeCards].sort(
    (a, b) => a.balanceInBase - b.balanceInBase
  );
  for (const card of cardsBySmallestBalance) {
    if (card.cycle?.isPaidThisCycle) continue;
    const contadoBase = cardContadoInBase(card, baseCur, fx);
    const minAlreadyQueued = !card.cycle?.isMinimumPaidThisCycle
      ? cardMinimumInBase(card, baseCur, fx)
      : 0;
    const extraToContado = round2(Math.max(0, contadoBase - minAlreadyQueued));
    if (extraToContado <= 0.01) continue;
    priorityQueue.push({
      id: `card-contado:${card.id}`,
      rank: rank++,
      bucket: "card_contado",
      targetKind: "card",
      targetId: card.id,
      label: `Completar Pago Contado · ${formatAccountDisplayName(card)}`,
      amountInBase: extraToContado,
      dueDate: card.cycle?.nextDueDate ?? null,
      daysUntil: card.cycle?.daysUntilDue ?? null,
      reason: "Corta intereses de tarjeta (~45–60% anual) en este ciclo.",
    });
  }

  // 6. Modified snowball for personal debts (smallest balance first)
  const debtsSnowball = [...activeDebts].sort(
    (a, b) => a.remainingInBase - b.remainingInBase
  );
  for (const debt of debtsSnowball) {
    priorityQueue.push({
      id: `debt-snowball:${debt.id}`,
      rank: rank++,
      bucket: "person_snowball",
      targetKind: "debt",
      targetId: debt.id,
      label: `Bola de nieve · ${debt.creditor} (${debt.title})`,
      amountInBase: debt.remainingInBase,
      dueDate: debt.due_date,
      daysUntil: debt.daysUntilDue,
      reason: "Deuda menor primero para liberar compromisos rápido y ganar tracción.",
    });
  }

  // Determine exact financial stage (1..6)
  let stageCode: StewardshipStageCode;
  let nextStageMilestone: string;

  const crisisThreshold = Math.max(essentialReserveTargetInBase, obligations14dInBase);
  if (liquidAssetsInBase < crisisThreshold || hasOverLimitCards) {
    stageCode = "CRISIS_STABILIZATION";
    const cashGap = round2(Math.max(0, crisisThreshold - liquidAssetsInBase));
    nextStageMilestone = hasOverLimitCards
      ? `Cubrir sobregiros de tarjeta y juntar ${formatMoney(cashGap, baseCur)} de oxígeno líquido para pasar a Etapa 2.`
      : `Acumular ${formatMoney(cashGap, baseCur)} en capital líquido (reserva de 15d + compromisos inmediatos) para pasar a Etapa 2.`;
  } else if (totalCardDebtInBase > 0.01) {
    stageCode = "CARD_ELIMINATION";
    nextStageMilestone = `Liquidar ${formatMoney(totalCardDebtInBase, baseCur)} en tarjetas de crédito para eliminar intereses altos y pasar a Etapa 3.`;
  } else if (totalGeneralDebtInBase > 0.01) {
    stageCode = "PEOPLE_DEBTS";
    nextStageMilestone = `Honrar y liquidar ${formatMoney(totalGeneralDebtInBase, baseCur)} en deudas con personas/préstamos para pasar a Etapa 4.`;
  } else if (liquidAssetsInBase < emergencyFundTargetInBase) {
    stageCode = "EMERGENCY_BUFFER";
    const efGap = round2(emergencyFundTargetInBase - liquidAssetsInBase);
    nextStageMilestone = `Completar ${formatMoney(efGap, baseCur)} adicionales para alcanzar ${emergencyMonths} meses de fondo de tranquilidad (${formatMoney(emergencyFundTargetInBase, baseCur)}).`;
  } else if (overview.summary.totalInvestmentsValueInBase < monthlyEssential) {
    stageCode = "WEALTH_BUILDING";
    const invGap = round2(
      Math.max(0, monthlyEssential - overview.summary.totalInvestmentsValueInBase)
    );
    nextStageMilestone = isSaasCustomer
      ? `Construir tu base inicial de inversión o ahorro productivo (+${formatMoney(invGap, baseCur)}) para alcanzar la Etapa 6.`
      : `Construir tu base inicial de inversión en ETFs/acciones (+${formatMoney(invGap, baseCur)}) antes de asignar capital real a opciones.`;
  } else {
    stageCode = "OPTIONS_TRADING_READY";
    nextStageMilestone = isSaasCustomer
      ? "¡Etapa 6 alcanzada! Mantén 0 deuda de tarjetas, fondo de tranquilidad intacto y haz crecer tu patrimonio con tu flujo libre."
      : "¡Etapa 6 alcanzada! Mantén 0 deuda de tarjetas, fondo intacto y limita el capital de opciones a máx. 10% de tu excedente libre.";
  }

  // Investing & Options Discipline Gate
  const etfStocksUnlocked =
    totalCardDebtInBase <= 0.01 &&
    totalGeneralDebtInBase <= 0.01 &&
    liquidAssetsInBase >= emergencyFundTargetInBase;
  const liquidSurplusAboveEmergency = round2(
    Math.max(0, liquidAssetsInBase - emergencyFundTargetInBase)
  );
  const optionsRealCapitalUnlocked =
    etfStocksUnlocked &&
    overview.summary.totalInvestmentsValueInBase >= monthlyEssential &&
    liquidSurplusAboveEmergency > 0;
  const suggestedRealOptionsCapInBase = optionsRealCapitalUnlocked
    ? round2(liquidSurplusAboveEmergency * 0.1)
    : 0;

  const remainingEmergencyToUnlockInBase = round2(
    Math.max(0, emergencyFundTargetInBase - liquidAssetsInBase)
  );
  const totalWorkRequired = round2(totalDebtInBase + emergencyFundTargetInBase);
  const completedEmergency = Math.min(liquidAssetsInBase, emergencyFundTargetInBase);
  const overallProgressPct =
    totalWorkRequired <= 0
      ? 100
      : Math.min(
          100,
          Math.max(
            0,
            Math.round((completedEmergency / totalWorkRequired) * 1000) / 10
          )
        );

  const gateMessage = isSaasCustomer
    ? optionsRealCapitalUnlocked || etfStocksUnlocked
      ? "Deudas en cero y fondo de tranquilidad cubierto: puedes destinar tus excedentes libres a inversión patrimonial o ahorro productivo."
      : totalCardDebtInBase > 0.01
        ? `Prioridad de rendimiento: liquidar tus tarjetas te ahorra 45–60% anual garantizado. Enfócate en cerrar ${formatMoney(totalCardDebtInBase, baseCur)} antes de invertir excedentes.`
        : totalGeneralDebtInBase > 0.01
          ? `Prioridad de flujo: liquida primero tus ${formatMoney(totalGeneralDebtInBase, baseCur)} en deudas generales para liberar capacidad mensual de ahorro e inversión.`
          : `Faltan ${formatMoney(remainingEmergencyToUnlockInBase, baseCur)} para completar tu fondo de tranquilidad (${emergencyMonths} meses) antes de pasar a inversión patrimonial.`
    : optionsRealCapitalUnlocked
      ? `Puerta abierta: puedes invertir excedentes en ETFs/acciones y asignar hasta ${formatMoney(suggestedRealOptionsCapInBase, baseCur)} (10% del excedente sobre tu fondo) a opciones.`
      : etfStocksUnlocked
        ? "ETFs y acciones desbloqueados. Consolida tu base patrimonial antes de arriesgar capital real en opciones (sigue practicando en Paper Trading)."
        : totalCardDebtInBase > 0.01
          ? `Candado activo: pagar tus tarjetas te da un retorno garantizado del 45–60% anual sin riesgo. Practica opciones solo en Paper Trading mientras liquidas ${formatMoney(totalCardDebtInBase, baseCur)} en tarjetas.`
          : totalGeneralDebtInBase > 0.01
            ? `Candado activo: honra primero tus ${formatMoney(totalGeneralDebtInBase, baseCur)} en deudas con personas. Mantén opciones en Paper Trading mientras tanto.`
            : `Candado activo: te faltan ${formatMoney(remainingEmergencyToUnlockInBase, baseCur)} para completar tu fondo de tranquilidad (${emergencyMonths} meses).`;

  const investingGate: StewardshipInvestingGate = {
    etfStocksUnlocked,
    optionsRealCapitalUnlocked,
    paperTradingRecommended: !isSaasCustomer && !optionsRealCapitalUnlocked,
    remainingDebtToUnlockInBase: totalDebtInBase,
    remainingEmergencyToUnlockInBase,
    suggestedRealOptionsCapInBase: isSaasCustomer ? 0 : suggestedRealOptionsCapInBase,
    overallProgressPct,
    gateMessage,
  };

  return {
    asOfDate: overview.today,
    baseCurrency: baseCur,
    stage: getStewardshipStageForAudience(STEWARDSHIP_STAGES[stageCode], isSaasCustomer),
    nextStageMilestone,
    monthlyEssentialExpenses: monthlyEssential,
    essentialReserveTargetInBase,
    emergencyFundTargetInBase,
    givingPct,
    liquidAssetsInBase,
    totalCardDebtInBase,
    totalGeneralDebtInBase,
    totalDebtInBase,
    hasOverLimitCards,
    obligations14dInBase,
    unpaidCardMinimums30dInBase,
    unpaidCardContado30dInBase,
    freeCashAbove14dInBase,
    priorityQueue,
    investingGate,
  };
}

/**
 * Deterministic Waterfall Income Allocator:
 * Given any incoming amount (e.g. client payment, freelance milestone, or help),
 * splits every quetzal in strict priority order so nothing important is missed.
 */
export function simulateIncomeAllocation(
  overview: FinanceOverviewPayload,
  incomingAmountInBase: number,
  options?: {
    isNewIncome?: boolean;
    givingPctOverride?: number;
    isSaasCustomer?: boolean;
  }
): IncomeAllocationPlan {
  const isSaasCustomer = Boolean(options?.isSaasCustomer);
  const safeAmount = round2(Math.max(0, Number(incomingAmountInBase) || 0));
  const isNewIncome = options?.isNewIncome !== false;
  const snapshot = computeStewardshipSnapshot(overview, { isSaasCustomer });
  const baseCur = snapshot.baseCurrency;
  const fx = overview.preferences.fx_rates ?? { USD: 7.75 };
  const givingPct =
    options?.givingPctOverride !== undefined
      ? round2(Math.max(0, Math.min(50, options.givingPctOverride)))
      : snapshot.givingPct;

  if (safeAmount <= 0) {
    return {
      incomingAmountInBase: 0,
      isNewIncome,
      givingPctApplied: isNewIncome ? givingPct : 0,
      totalAllocatedInBase: 0,
      unallocatedRemainderInBase: 0,
      steps: [],
    };
  }

  let remaining = safeAmount;
  const steps: IncomeAllocationStep[] = [];
  let order = 1;

  const pushStep = (
    step: Omit<IncomeAllocationStep, "order" | "remainingCashAfterInBase">
  ) => {
    const amt = round2(Math.min(remaining, Math.max(0, step.allocatedInBase)));
    if (amt <= 0.009) return 0;
    remaining = round2(Math.max(0, remaining - amt));
    steps.push({
      ...step,
      allocatedInBase: amt,
      order: order++,
      remainingCashAfterInBase: remaining,
    });
    return amt;
  };

  // 1. Optional configured set-aside / generosity (only on fresh incoming income when configured > 0)
  if (isNewIncome && givingPct > 0 && remaining > 0) {
    const givingAmt = round2((safeAmount * givingPct) / 100);
    pushStep({
      id: "alloc:giving",
      bucket: "giving",
      label: isSaasCustomer
        ? `Apartado configurado (${givingPct}%)`
        : `Diezmo / Generosidad (${givingPct}%)`,
      targetKind: "giving",
      targetId: null,
      allocatedInBase: givingAmt,
      impactNote: isSaasCustomer
        ? "Porcentaje apartado según tus reglas configuradas antes de distribuir el resto."
        : "Primer fruto apartado con orden antes de distribuir el resto.",
    });
  }

  // Track card & debt running allocations so we never over-allocate past a balance
  const cardPaidSoFar = new Map<string, number>();
  const debtPaidSoFar = new Map<string, number>();

  const activeCards = overview.accounts
    .filter((a) => a.is_active && a.account_type === "credit_card")
    .sort((a, b) => (a.cycle?.daysUntilDue ?? 99) - (b.cycle?.daysUntilDue ?? 99));
  const activeDebts = overview.debts.filter(
    (d) => d.status === "active" && d.remaining_balance > 0.01
  );
  const activeRecurring14d = overview.recurring
    .filter((r) => r.status === "active" && r.kind !== "income" && r.daysUntilDue <= 14)
    .sort((a, b) => a.daysUntilDue - b.daysUntilDue);

  // 2. Survival Oxygen Floor (cap at 50% of remaining if urgent unpaid card minimums exist)
  const reserveGap = round2(
    Math.max(0, snapshot.essentialReserveTargetInBase - snapshot.liquidAssetsInBase)
  );
  if (reserveGap > 0 && remaining > 0) {
    const cap =
      snapshot.unpaidCardMinimums30dInBase > 0
        ? round2(Math.max(0, remaining - snapshot.unpaidCardMinimums30dInBase))
        : remaining;
    const reserveAlloc =
      snapshot.unpaidCardMinimums30dInBase > 0 && cap < reserveGap
        ? round2(Math.min(reserveGap, remaining * 0.45))
        : Math.min(reserveGap, remaining);
    if (reserveAlloc > 0) {
      pushStep({
        id: "alloc:essential-reserve",
        bucket: "essential_reserve",
        label: "Reserva esencial (comida y servicios básicos)",
        targetKind: "reserve",
        targetId: null,
        allocatedInBase: reserveAlloc,
        impactNote: `Protege tu piso básico de 15 días (${formatMoney(snapshot.essentialReserveTargetInBase, baseCur)}) para no volver a endeudarte por comida.`,
      });
    }
  }

  // 3. Unpaid Credit Card Minimums (never miss a minimum payment!)
  for (const card of activeCards) {
    if (remaining <= 0) break;
    if (card.cycle?.isPaidThisCycle || card.cycle?.isMinimumPaidThisCycle) continue;
    const minBase = cardMinimumInBase(card, baseCur, fx);
    if (minBase <= 0) continue;
    const paid = pushStep({
      id: `alloc:card-min:${card.id}`,
      bucket: "card_minimum",
      label: `Pago mínimo · ${formatAccountDisplayName(card)}`,
      targetKind: "card",
      targetId: card.id,
      allocatedInBase: minBase,
      impactNote:
        card.cycle?.nextDueDate
          ? `Evita mora y recargos (vence ${card.cycle.nextDueDate}).`
          : "Evita mora y recargos del ciclo.",
    });
    cardPaidSoFar.set(card.id, round2((cardPaidSoFar.get(card.id) ?? 0) + paid));
  }

  // 4. Urgent recurring commitments due within 14d (keep productive work tools alive)
  for (const rec of activeRecurring14d) {
    if (remaining <= 0) break;
    if (rec.amountInBase <= 0) continue;
    const isVar = rec.isVariable || rec.amount_mode === "variable";
    pushStep({
      id: `alloc:rec:${rec.id}`,
      bucket: "recurring_essential",
      label: isVar ? `Servicio variable (est.) · ${rec.name}` : `Compromiso fijo · ${rec.name}`,
      targetKind: "recurring",
      targetId: rec.id,
      allocatedInBase: rec.amountInBase,
      impactNote: isVar
        ? `Reserva estimada para el ${rec.next_due_date} (ajusta al monto real del recibo al pagar).`
        : `Cubre renovación del ${rec.next_due_date} (evalúa pausarla si no aporta ingresos).`,
    });
  }

  // 5. Agreed monthly installments with people (honor commitments)
  for (const debt of [...activeDebts]
    .filter((d) => d.monthly_payment && d.monthly_payment > 0)
    .sort((a, b) => a.remainingInBase - b.remainingInBase)) {
    if (remaining <= 0) break;
    const instNative = Math.min(debt.monthly_payment!, debt.remaining_balance);
    const instBase = convertToBaseCurrency(instNative, debt.currency, baseCur, fx).amountInBase;
    const paid = pushStep({
      id: `alloc:debt-inst:${debt.id}`,
      bucket: "person_installment",
      label: `Cuota acordada · ${debt.creditor}`,
      targetKind: "debt",
      targetId: debt.id,
      allocatedInBase: instBase,
      impactNote: `Cumple el abono mensual acordado (${debt.title}).`,
    });
    debtPaidSoFar.set(debt.id, round2((debtPaidSoFar.get(debt.id) ?? 0) + paid));
  }

  // 6. Clear credit card over-limits first, then Pago Contado, then full card payoff (smallest card first)
  const cardsSmallestFirst = [...activeCards].sort(
    (a, b) => a.balanceInBase - b.balanceInBase
  );

  for (const card of cardsSmallestFirst) {
    if (remaining <= 0) break;
    const already = cardPaidSoFar.get(card.id) ?? 0;
    const overBase = cardOverlimitInBase(card, baseCur, fx);
    const overRemaining = round2(Math.max(0, overBase - already));
    if (overRemaining <= 0.01) continue;
    const paid = pushStep({
      id: `alloc:card-over:${card.id}`,
      bucket: "card_overlimit",
      label: `Quitar sobregiro · ${formatAccountDisplayName(card)}`,
      targetKind: "card",
      targetId: card.id,
      allocatedInBase: overRemaining,
      impactNote: "Saca la tarjeta de sobregiro y frena comisiones extra.",
    });
    cardPaidSoFar.set(card.id, round2(already + paid));
  }

  for (const card of cardsSmallestFirst) {
    if (remaining <= 0) break;
    if (card.cycle?.isPaidThisCycle) continue;
    const already = cardPaidSoFar.get(card.id) ?? 0;
    const contadoBase = cardContadoInBase(card, baseCur, fx);
    const contadoRemaining = round2(Math.max(0, contadoBase - already));
    if (contadoRemaining <= 0.01) continue;
    const paid = pushStep({
      id: `alloc:card-contado:${card.id}`,
      bucket: "card_contado",
      label: `Pago Contado · ${formatAccountDisplayName(card)}`,
      targetKind: "card",
      targetId: card.id,
      allocatedInBase: contadoRemaining,
      impactNote:
        remaining >= contadoRemaining
          ? "Cubre el 100% del Pago Contado — cero intereses este mes."
          : "Reduce capital sujeto a intereses altos (~45–60% anual).",
    });
    cardPaidSoFar.set(card.id, round2(already + paid));
  }

  for (const card of cardsSmallestFirst) {
    if (remaining <= 0) break;
    const already = cardPaidSoFar.get(card.id) ?? 0;
    const principalRemaining = round2(Math.max(0, card.balanceInBase - already));
    if (principalRemaining <= 0.01) continue;
    const paid = pushStep({
      id: `alloc:card-principal:${card.id}`,
      bucket: "card_principal",
      label: `Liquidar saldo total · ${formatAccountDisplayName(card)}`,
      targetKind: "card",
      targetId: card.id,
      allocatedInBase: principalRemaining,
      impactNote:
        remaining >= principalRemaining
          ? "¡Deja esta tarjeta en Q0.00 definitivamente!"
          : "Abono directo a capital de tarjeta.",
    });
    cardPaidSoFar.set(card.id, round2(already + paid));
  }

  // 7. Modified Snowball on People / General Debts (smallest remaining balance first)
  for (const debt of [...activeDebts].sort(
    (a, b) => a.remainingInBase - b.remainingInBase
  )) {
    if (remaining <= 0) break;
    const already = debtPaidSoFar.get(debt.id) ?? 0;
    const remDebt = round2(Math.max(0, debt.remainingInBase - already));
    if (remDebt <= 0.01) continue;
    const paid = pushStep({
      id: `alloc:debt-snow:${debt.id}`,
      bucket: "person_snowball",
      label: `Abono extra · ${debt.creditor} (${debt.title})`,
      targetKind: "debt",
      targetId: debt.id,
      allocatedInBase: remDebt,
      impactNote:
        remaining >= remDebt
          ? `¡Liquida 100% la deuda con ${debt.creditor}!`
          : `Reduce tu deuda con ${debt.creditor} y acelera la bola de nieve.`,
    });
    debtPaidSoFar.set(debt.id, round2(already + paid));
  }

  // 8. Emergency Fund (3-6 months essentials)
  const reservedInStep2 = steps
    .filter((s) => s.bucket === "essential_reserve")
    .reduce((sum, s) => sum + s.allocatedInBase, 0);
  const emergencyGap = round2(
    Math.max(0, snapshot.emergencyFundTargetInBase - snapshot.liquidAssetsInBase - reservedInStep2)
  );
  if (emergencyGap > 0.01 && remaining > 0) {
    pushStep({
      id: "alloc:emergency-fund",
      bucket: "emergency_fund",
      label: `Fondo de tranquilidad (${overview.preferences.emergency_fund_months ?? 3} meses)`,
      targetKind: "reserve",
      targetId: null,
      allocatedInBase: emergencyGap,
      impactNote: `Colchón líquido para operar con paz sin volver jamás a endeudarte.`,
    });
  }

  // 9. Wealth Building (100% base investments for SaaS; 90/10 ETF + Options cap for Bosque owner)
  if (remaining > 0.01) {
    if (isSaasCustomer) {
      pushStep({
        id: "alloc:etf-stocks",
        bucket: "etf_stocks",
        label: "Inversión patrimonial y ahorro productivo",
        targetKind: "investment",
        targetId: null,
        allocatedInBase: remaining,
        impactNote: "Excedente post-deudas y fondo destinado a crecimiento patrimonial compuesto.",
      });
    } else {
      const optionsShare = round2(remaining * 0.1);
      const etfShare = round2(remaining - optionsShare);
      if (etfShare > 0.01) {
        pushStep({
          id: "alloc:etf-stocks",
          bucket: "etf_stocks",
          label: "Inversión patrimonial base (ETFs / Acciones)",
          targetKind: "investment",
          targetId: null,
          allocatedInBase: etfShare,
          impactNote: "90% del excedente post-deudas y fondo hacia crecimiento compuesto sólido.",
        });
      }
      if (optionsShare > 0.01) {
        pushStep({
          id: "alloc:options-capital",
          bucket: "options_capital",
          label: "Capital disciplinado de Opciones (/trading)",
          targetKind: "options",
          targetId: null,
          allocatedInBase: optionsShare,
          impactNote: "Máx. 10% del excedente libre, con 0 deudas y fondo de emergencia intacto.",
        });
      }
    }
  }

  const totalAllocatedInBase = round2(
    steps.reduce((sum, s) => sum + s.allocatedInBase, 0)
  );

  return {
    incomingAmountInBase: safeAmount,
    isNewIncome,
    givingPctApplied: isNewIncome ? givingPct : 0,
    totalAllocatedInBase,
    unallocatedRemainderInBase: round2(Math.max(0, safeAmount - totalAllocatedInBase)),
    steps,
  };
}

/**
 * Deterministic Spend Guard ("¿Puedo gastar Q... en esto?"):
 * Protects 14-day must-pay commitments and essential floor before approving discretionary spends.
 */
export function evaluateSpendDecision(
  overview: FinanceOverviewPayload,
  amountInBase: number,
  options?: {
    isBusinessProductive?: boolean;
    isSaasCustomer?: boolean;
  }
): SpendGuardResult {
  const safeAmt = round2(Math.max(0, Number(amountInBase) || 0));
  const isProductive = Boolean(options?.isBusinessProductive);
  const isSaasCustomer = Boolean(options?.isSaasCustomer);
  const snap = computeStewardshipSnapshot(overview, { isSaasCustomer });
  const baseCur = snap.baseCurrency;

  const liquidBeforeInBase = snap.liquidAssetsInBase;
  const liquidAfterInBase = round2(liquidBeforeInBase - safeAmt);
  const safetyMarginAfterInBase = round2(liquidAfterInBase - snap.obligations14dInBase);

  let verdict: SpendGuardVerdict;
  let headline: string;
  let reason: string;
  let suggestedAlternative: string;

  if (liquidBeforeInBase < safeAmt) {
    verdict = "NO_RECOMENDADO";
    headline = "No recomendado — no cuentas con capital líquido suficiente";
    reason = `Tu capital disponible es ${formatMoney(liquidBeforeInBase, baseCur)} y el gasto es de ${formatMoney(safeAmt, baseCur)}. Hacerlo te empujaría a endeudarte más.`;
    suggestedAlternative = isProductive
      ? isSaasCustomer
        ? "Asegura primero el ingreso o usa una alternativa gratuita o de menor costo antes de comprometer tu liquidez."
        : "Cobra primero un anticipo del cliente o usa alternativas gratuitas/open-source hasta cerrar el primer ingreso."
      : "Pospón este gasto hasta generar flujo nuevo y cubrir tus compromisos de los próximos 14 días.";
  } else if (safetyMarginAfterInBase < 0) {
    verdict = isProductive && liquidAfterInBase >= 0 ? "SOLO_SI_GENERA_INGRESO" : "NO_RECOMENDADO";
    headline =
      verdict === "SOLO_SI_GENERA_INGRESO"
        ? "Solo si desbloquea ingresos inmediatos"
        : "No recomendado — compromete tus pagos obligatorios de 14 días";
    reason = `Tienes ${formatMoney(snap.obligations14dInBase, baseCur)} en compromisos próximos (14d). Este gasto te dejaría un faltante de ${formatMoney(Math.abs(safetyMarginAfterInBase), baseCur)}.`;
    suggestedAlternative = isProductive
      ? isSaasCustomer
        ? "Aprueba esto únicamente si te ayuda a generar ingresos confirmados que superen ampliamente este costo."
        : "Aprueba esto ÚNICAMENTE si ya tienes cliente confirmado que cubra al menos 3x este costo en los próximos días."
      : `Guarda esos ${formatMoney(safeAmt, baseCur)} para cubrir tus mínimos y compromisos de los próximos 14 días.`;
  } else if (
    snap.stage.stageNumber <= 2 &&
    safetyMarginAfterInBase < snap.essentialReserveTargetInBase
  ) {
    verdict = isProductive ? "SOLO_SI_GENERA_INGRESO" : "NO_RECOMENDADO";
    headline = isProductive
      ? "Aprobado solo si produce retorno directo"
      : "Mejor posponer — estás en etapa de estabilización/tarjetas";
    reason = `Aunque alcanzas a cubrir tus 14 días, quedarías con ${formatMoney(safetyMarginAfterInBase, baseCur)} libres (por debajo de tu reserva esencial de ${formatMoney(snap.essentialReserveTargetInBase, baseCur)}).`;
    suggestedAlternative = isProductive
      ? isSaasCustomer
        ? "Verifica que sea indispensable para generar ingresos; si existe una opción gratuita o más económica, úsala hoy."
        : "Verifica que sea estrictamente indispensable para entregar un proyecto; si hay versión gratuita, úsala hoy."
      : `Abonar esos ${formatMoney(safeAmt, baseCur)} a tus tarjetas te ahorra ~4–5% mensual en intereses.`;
  } else if (snap.stage.stageNumber <= 3 && !isProductive) {
    verdict = "APROBADO_CON_CAUTELA";
    headline = "Posible con cautela — cubierto sin tocar tarjetas";
    reason = `Te quedan ${formatMoney(safetyMarginAfterInBase, baseCur)} libres después de compromisos de 14 días, pero sigues en ${snap.stage.shortTitle}.`;
    suggestedAlternative = `Si decides ahorrarlo hoy, acortas tu salida de deuda en ${formatMoney(safeAmt, baseCur)}.`;
  } else {
    verdict = "APROBADO_CON_CAUTELA";
    headline = "Aprobado dentro de tu margen líquido";
    reason = `Cubierto con capital propio dejando ${formatMoney(safetyMarginAfterInBase, baseCur)} libres por encima de tus próximos 14 días.`;
    suggestedAlternative = "Regístralo al instante con Colibrí para mantener tu flujo de caja exacto.";
  }

  return {
    amountInBase: safeAmt,
    verdict,
    headline,
    reason,
    suggestedAlternative,
    liquidBeforeInBase,
    liquidAfterInBase,
    obligations14dInBase: snap.obligations14dInBase,
    safetyMarginAfterInBase,
  };
}
