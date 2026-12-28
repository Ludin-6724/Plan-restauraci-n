export type SimulatorCurrency = "GTQ" | "USD";
export type SimulatorMovementKind = "expense" | "income" | "card_payment";

export interface SimulatorCard {
  id: "bac" | "bi";
  name: string;
  balanceGtq: number;
  balanceUsd: number;
  limitGtq: number;
  cutDay: number;
  payDay: number;
  daysInterestFree: number;
  minimumGtq: number;
}

export interface SimulatorMovement {
  id: string;
  kind: SimulatorMovementKind;
  merchant: string;
  category: string;
  accountLabel: string;
  amount: number;
  currency: SimulatorCurrency;
  amountGtq: number;
  timestampLabel: string;
  isUserAdded?: boolean;
}

export interface SimulatorState {
  fxUsdToGtq: number;
  liquidCapitalGtq: number;
  receivablesGtq: number;
  fixedExpensesGtq: number;
  cards: SimulatorCard[];
  movements: SimulatorMovement[];
}

export interface SimulatorMetrics {
  liquidCapitalGtq: number;
  totalCardDebtGtq: number;
  receivablesGtq: number;
  fixedExpensesGtq: number;
  totalAvailableGtq: number;
  totalCommittedGtq: number;
  freeLiquidity30dGtq: number;
  dailySafeToSpendGtq: number;
  monthlyMinInterestLeakGtq: number;
  recommendedCardName: string;
  recommendedCardWindowLabel: string;
}

export interface ParsedSimulatorCommand {
  kind: SimulatorMovementKind;
  amount: number;
  currency: SimulatorCurrency;
  amountGtq: number;
  merchant: string;
  category: string;
  accountLabel: string;
  cardId: "bac" | "bi" | null;
  impactSummary: string;
}

export type ParseSimulatorResult =
  | { ok: true; command: ParsedSimulatorCommand }
  | { ok: false; hint: string };

export interface DebtSnowballPreview {
  baseMonths: number;
  acceleratedMonths: number;
  monthsSaved: number;
  interestSavedGtq: number;
}

export const SIMULATOR_FX_USD_TO_GTQ = 7.75;
const GT_CARD_MONTHLY_RATE = 0.038;
const MINUS_SIGN = "\u2212";

export const SIMULATOR_QUICK_PROMPTS = [
  {
    label: "Gasté Q85 en almuerzo con BAC",
    text: "Gasté Q85 en almuerzo con BAC",
  },
  {
    label: "Me pagaron Q3,200 del proyecto",
    text: "Me pagaron Q3,200 del proyecto web",
  },
  {
    label: "Aboné Q1,200 a mi tarjeta BAC",
    text: "Aboné Q1,200 a mi tarjeta BAC",
  },
] as const;

export const SIMULATED_OCR_RECEIPT = {
  cardId: "bi" as const,
  institution: "Banco Industrial · Banca en Línea",
  cardName: "BI Clásica Bimoneda •••• 4821",
  balanceGtq: 1420,
  balanceUsd: 80,
  cutDateLabel: "Día 25 de cada mes",
  payDateLabel: "Día 18 del mes siguiente",
  minimumGtq: 185,
  fullPayGtq: 2040,
  estimatedInterestAvoidedGtq: 78,
  bestCardToday: "BAC Clásica (corte día 18 · hasta 45 días sin interés)",
} as const;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatGtq(amount: number, opts?: { signed?: boolean }): string {
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat("es-GT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  if (opts?.signed) {
    return amount >= 0 ? `+Q${formatted}` : `${MINUS_SIGN}Q${formatted}`;
  }
  return amount < 0 ? `${MINUS_SIGN}Q${formatted}` : `Q${formatted}`;
}

export function formatUsd(amount: number): string {
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(amount));
  return amount < 0 ? `${MINUS_SIGN}US$${formatted}` : `US$${formatted}`;
}

export function createInitialSimulatorState(): SimulatorState {
  return {
    fxUsdToGtq: SIMULATOR_FX_USD_TO_GTQ,
    liquidCapitalGtq: 6450,
    receivablesGtq: 2800,
    fixedExpensesGtq: 1950,
    cards: [
      {
        id: "bac",
        name: "BAC Clásica",
        balanceGtq: 2140,
        balanceUsd: 120,
        limitGtq: 8000,
        cutDay: 18,
        payDay: 11,
        daysInterestFree: 31,
        minimumGtq: 310,
      },
      {
        id: "bi",
        name: "BI Clásica",
        balanceGtq: 680,
        balanceUsd: 0,
        limitGtq: 6000,
        cutDay: 25,
        payDay: 18,
        daysInterestFree: 38,
        minimumGtq: 110,
      },
    ],
    movements: [
      {
        id: "seed-1",
        kind: "expense",
        merchant: "Supermercado La Torre",
        category: "Alimentación",
        accountLabel: "BAC Clásica",
        amount: 420,
        currency: "GTQ",
        amountGtq: 420,
        timestampLabel: "Hoy · 09:15",
      },
      {
        id: "seed-2",
        kind: "income",
        merchant: "Anticipo cliente diseño",
        category: "Ingresos",
        accountLabel: "BI Monetaria",
        amount: 2400,
        currency: "GTQ",
        amountGtq: 2400,
        timestampLabel: "Ayer · 16:40",
      },
      {
        id: "seed-3",
        kind: "expense",
        merchant: "Gasolina Shell",
        category: "Transporte",
        accountLabel: "BI Clásica",
        amount: 260,
        currency: "GTQ",
        amountGtq: 260,
        timestampLabel: "Hace 2 días",
      },
    ],
  };
}

export function computeSimulatorMetrics(state: SimulatorState): SimulatorMetrics {
  const totalCardDebtGtq = round2(
    state.cards.reduce(
      (sum, card) => sum + card.balanceGtq + card.balanceUsd * state.fxUsdToGtq,
      0
    )
  );
  const totalAvailableGtq = round2(state.liquidCapitalGtq + state.receivablesGtq);
  const totalCommittedGtq = round2(totalCardDebtGtq + state.fixedExpensesGtq);
  const freeLiquidity30dGtq = round2(totalAvailableGtq - totalCommittedGtq);
  const dailySafeToSpendGtq = round2(Math.max(0, freeLiquidity30dGtq) / 30);
  const monthlyMinInterestLeakGtq = round2(totalCardDebtGtq * GT_CARD_MONTHLY_RATE);

  // Pick card with healthier headroom & longer interest-free float
  const scoredCards = state.cards.map((card) => {
    const usedGtq = card.balanceGtq + card.balanceUsd * state.fxUsdToGtq;
    const util = card.limitGtq > 0 ? usedGtq / card.limitGtq : 0;
    const score = card.daysInterestFree - util * 25;
    return { card, score };
  });
  scoredCards.sort((a, b) => b.score - a.score);
  const best = scoredCards[0]?.card ?? state.cards[0]!;

  return {
    liquidCapitalGtq: round2(state.liquidCapitalGtq),
    totalCardDebtGtq,
    receivablesGtq: round2(state.receivablesGtq),
    fixedExpensesGtq: round2(state.fixedExpensesGtq),
    totalAvailableGtq,
    totalCommittedGtq,
    freeLiquidity30dGtq,
    dailySafeToSpendGtq,
    monthlyMinInterestLeakGtq,
    recommendedCardName: best.name,
    recommendedCardWindowLabel: `${best.daysInterestFree}d sin interés`,
  };
}

function normalizeForMatch(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function extractAmountAndCurrency(raw: string): {
  amount: number;
  currency: SimulatorCurrency;
} | null {
  const norm = normalizeForMatch(raw);

  // Explicit USD patterns: US$25, $25, 25 usd, 25 dolares
  const usdPrefix = raw.match(/(?:us\$|usd|\$)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
  if (usdPrefix?.[1]) {
    const val = Number(usdPrefix[1].replace(/,/g, ""));
    if (Number.isFinite(val) && val > 0) return { amount: round2(val), currency: "USD" };
  }

  const usdSuffix = norm.match(/([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:usd|dolares|dolar)\b/i);
  if (usdSuffix?.[1]) {
    const val = Number(usdSuffix[1].replace(/,/g, ""));
    if (Number.isFinite(val) && val > 0) return { amount: round2(val), currency: "USD" };
  }

  // Explicit GTQ prefix: Q85, Q 1,200.50, GTQ 450
  const gtqPrefix = raw.match(/(?:gtq|q\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
  if (gtqPrefix?.[1]) {
    const val = Number(gtqPrefix[1].replace(/,/g, ""));
    if (Number.isFinite(val) && val > 0) return { amount: round2(val), currency: "GTQ" };
  }

  // Generic standalone number (default to GTQ in Guatemala)
  const generic = raw.match(/\b([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b/);
  if (generic?.[1]) {
    const val = Number(generic[1].replace(/,/g, ""));
    if (Number.isFinite(val) && val > 0) return { amount: round2(val), currency: "GTQ" };
  }

  return null;
}

function detectCategory(norm: string, kind: SimulatorMovementKind): string {
  if (kind === "income") return "Ingresos";
  if (kind === "card_payment") return "Abono tarjeta";
  if (/(almuerzo|comida|cena|desayuno|cafe|restaurante|super|torre|paiz|walmart|pizza|pollo|mcdonald)/.test(norm)) {
    return "Alimentación";
  }
  if (/(gasolina|uber|parqueo|bus|taxi|transporte|shell|texaco|llanta)/.test(norm)) {
    return "Transporte";
  }
  if (/(luz|agua|internet|claro|tigo|alquiler|renta|telefono|plan)/.test(norm)) {
    return "Servicios";
  }
  if (/(farmacia|medico|doctor|salud|gimnasio|medicina)/.test(norm)) {
    return "Salud";
  }
  return "Compras";
}

function extractMerchant(
  raw: string,
  norm: string,
  kind: SimulatorMovementKind,
  cardId: "bac" | "bi" | null
): string {
  if (kind === "card_payment") {
    return cardId === "bi" ? "Abono tarjeta BI Clásica" : "Abono tarjeta BAC Clásica";
  }

  const afterPrep = raw.match(
    /\b(?:en|de|del|por)\s+([A-Za-zÁÉÍÓÚáéíóúÑñ0-9'’&.\-\s]{2,40})/i
  );
  if (afterPrep?.[1]) {
    const cleaned = afterPrep[1]
      .replace(/\b(?:con|en|a)\s+(?:mi\s+|la\s+)?(?:tarjeta|bac|bi|efectivo|banco).*$/i, "")
      .replace(/[.,;:!?]+$/, "")
      .trim();
    if (cleaned.length >= 2) {
      return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    }
  }

  if (kind === "income") return "Ingreso registrado";
  if (/(almuerzo|cafe|desayuno|cena)/.test(norm)) return "Consumo restaurante";
  if (/(gasolina|uber)/.test(norm)) return "Movilidad";
  return "Gasto rápido";
}

export function parseSimulatorCommand(
  rawInput: string,
  fxUsdToGtq = SIMULATOR_FX_USD_TO_GTQ
): ParseSimulatorResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      hint: "Escribe un monto en quetzales o dólares, por ejemplo: «Gasté Q85 en almuerzo».",
    };
  }

  const extracted = extractAmountAndCurrency(trimmed);
  if (!extracted || extracted.amount > 1_000_000) {
    return {
      ok: false,
      hint: "Incluye un monto válido (ej. Q120, $25 o 350) para simular el registro al instante.",
    };
  }

  const norm = normalizeForMatch(trimmed);
  const mentionsBiCard =
    /\bbi\b/.test(norm) && /\b(tarjeta|clasica|credito|abone|abono|abonar|pague|pago|pagar|con)\b/.test(norm);

  // "Pagué Q350 de internet con mi tarjeta BAC" is an expense paid WITH a card,
  // whereas "Aboné Q1,200 a mi tarjeta BAC" or "Pagué mi tarjeta BI" is a card payment.
  const paidWithCard = /\bcon\s+(?:mi\s+|la\s+)?(?:tarjeta|bac|bi|visa|mastercard|credito)\b/.test(
    norm
  );
  const paidToCard =
    /\b(abone|abono|abonar)\b/.test(norm) ||
    (!paidWithCard &&
      /\b(?:pague|pagar|pago)\b/.test(norm) &&
      /\b(?:a\s+(?:mi\s+|la\s+)?(?:tarjeta|bac|bi|visa|mastercard|credito)|de\s+(?:mi\s+|la\s+)?(?:tarjeta|bac|bi|credito)|mi\s+(?:tarjeta|bac|bi)|la\s+tarjeta)\b/.test(
        norm
      ));

  let kind: SimulatorMovementKind = "expense";
  if (paidToCard) {
    kind = "card_payment";
  } else if (
    /\b(me pagaron|cobre|cobro|ingreso|ingresos|entraron|entro|recibi|vendi|deposito|salario|quincena|sueldo|bono)\b/.test(
      norm
    )
  ) {
    kind = "income";
  }

  let cardId: "bac" | "bi" | null = null;
  let accountLabel = "BI Monetaria";

  if (kind === "card_payment") {
    cardId = /\bbi\b/.test(norm) ? "bi" : "bac";
    accountLabel = cardId === "bi" ? "BI Monetaria → BI Clásica" : "BI Monetaria → BAC Clásica";
  } else if (kind === "income") {
    cardId = null;
    accountLabel = /\befectivo\b/.test(norm) ? "Efectivo" : "BI Monetaria";
  } else if (/\bbac\b/.test(norm)) {
    cardId = "bac";
    accountLabel = "BAC Clásica";
  } else if (mentionsBiCard) {
    cardId = "bi";
    accountLabel = "BI Clásica";
  } else if (/\btarjeta\b/.test(norm)) {
    cardId = "bac";
    accountLabel = "BAC Clásica";
  } else if (/\befectivo\b/.test(norm)) {
    cardId = null;
    accountLabel = "Efectivo";
  }

  const amountGtq =
    extracted.currency === "USD"
      ? round2(extracted.amount * fxUsdToGtq)
      : extracted.amount;

  const category = detectCategory(norm, kind);
  const merchant = extractMerchant(trimmed, norm, kind, cardId);

  const impactSummary =
    kind === "income"
      ? `Suma ${formatGtq(amountGtq)} a tu capital líquido y liquidez libre 30d.`
      : kind === "card_payment"
        ? `Reduce ${formatGtq(amountGtq)} de deuda en ${cardId === "bi" ? "BI Clásica" : "BAC Clásica"} usando tu capital.`
        : cardId
          ? `Suma ${formatGtq(amountGtq)} al saldo de ${accountLabel} y ajusta tu libre 30d.`
          : `Descuenta ${formatGtq(amountGtq)} de ${accountLabel} al instante.`;

  return {
    ok: true,
    command: {
      kind,
      amount: extracted.amount,
      currency: extracted.currency,
      amountGtq,
      merchant,
      category,
      accountLabel,
      cardId,
      impactSummary,
    },
  };
}

export function applySimulatorCommand(
  state: SimulatorState,
  command: ParsedSimulatorCommand,
  movementId: string
): { nextState: SimulatorState; movement: SimulatorMovement } {
  let liquidCapitalGtq = state.liquidCapitalGtq;
  const cards = state.cards.map((card) => ({ ...card }));
  let effectiveAmountGtq = command.amountGtq;

  if (command.kind === "income") {
    liquidCapitalGtq = round2(liquidCapitalGtq + command.amountGtq);
  } else if (command.kind === "card_payment") {
    const target = cards.find((c) => c.id === (command.cardId ?? "bac"));
    if (target) {
      const targetTotalDebtGtq = round2(
        target.balanceGtq + target.balanceUsd * state.fxUsdToGtq
      );
      const payableGtq = round2(
        Math.min(Math.max(0, liquidCapitalGtq), Math.min(command.amountGtq, targetTotalDebtGtq))
      );
      effectiveAmountGtq = payableGtq;
      liquidCapitalGtq = round2(Math.max(0, liquidCapitalGtq - payableGtq));

      if (command.currency === "USD" && target.balanceUsd > 0) {
        const requestedUsd = round2(payableGtq / state.fxUsdToGtq);
        const appliedUsd = Math.min(target.balanceUsd, requestedUsd);
        target.balanceUsd = round2(target.balanceUsd - appliedUsd);
        const leftoverGtq = round2(payableGtq - appliedUsd * state.fxUsdToGtq);
        if (leftoverGtq > 0) {
          target.balanceGtq = round2(Math.max(0, target.balanceGtq - leftoverGtq));
        }
      } else {
        const appliedGtq = Math.min(target.balanceGtq, payableGtq);
        target.balanceGtq = round2(target.balanceGtq - appliedGtq);
        const leftoverGtq = round2(payableGtq - appliedGtq);
        if (leftoverGtq > 0 && target.balanceUsd > 0) {
          const appliedUsd = Math.min(target.balanceUsd, leftoverGtq / state.fxUsdToGtq);
          target.balanceUsd = round2(Math.max(0, target.balanceUsd - appliedUsd));
        }
      }
    }
  } else if (command.cardId) {
    const target = cards.find((c) => c.id === command.cardId);
    if (target) {
      if (command.currency === "USD") {
        target.balanceUsd = round2(target.balanceUsd + command.amount);
      } else {
        target.balanceGtq = round2(target.balanceGtq + command.amountGtq);
      }
    }
  } else {
    liquidCapitalGtq = round2(liquidCapitalGtq - command.amountGtq);
  }

  const movement: SimulatorMovement = {
    id: movementId,
    kind: command.kind,
    merchant: command.merchant,
    category: command.category,
    accountLabel: command.accountLabel,
    amount: command.amount,
    currency: command.currency,
    amountGtq: effectiveAmountGtq,
    timestampLabel: "Ahora · Colibrí IA",
    isUserAdded: true,
  };

  return {
    nextState: {
      ...state,
      liquidCapitalGtq,
      cards,
      movements: [movement, ...state.movements].slice(0, 6),
    },
    movement,
  };
}

/** Applies the simulated Banco Industrial OCR statement to the BI Clásica card in state. */
export function applySimulatedOcrReceipt(
  state: SimulatorState,
  movementId: string
): { nextState: SimulatorState; deltaGtq: number } {
  const cards = state.cards.map((card) => ({ ...card }));
  const biCard = cards.find((c) => c.id === SIMULATED_OCR_RECEIPT.cardId);

  const prevBiTotalGtq = biCard
    ? round2(biCard.balanceGtq + biCard.balanceUsd * state.fxUsdToGtq)
    : 0;

  if (biCard) {
    biCard.balanceGtq = SIMULATED_OCR_RECEIPT.balanceGtq;
    biCard.balanceUsd = SIMULATED_OCR_RECEIPT.balanceUsd;
    biCard.minimumGtq = SIMULATED_OCR_RECEIPT.minimumGtq;
  }

  const nextBiTotalGtq = round2(
    SIMULATED_OCR_RECEIPT.balanceGtq +
      SIMULATED_OCR_RECEIPT.balanceUsd * state.fxUsdToGtq
  );
  const deltaGtq = round2(nextBiTotalGtq - prevBiTotalGtq);

  const movement: SimulatorMovement = {
    id: movementId,
    kind: "expense",
    merchant: "Estado de cuenta BI Clásica",
    category: "Lectura OCR",
    accountLabel: "BI Clásica · OCR",
    amount: Math.abs(deltaGtq) || nextBiTotalGtq,
    currency: "GTQ",
    amountGtq: Math.abs(deltaGtq) || nextBiTotalGtq,
    timestampLabel: "Ahora · OCR Bancario",
    isUserAdded: true,
  };

  return {
    nextState: {
      ...state,
      cards,
      movements: [movement, ...state.movements.filter((m) => m.category !== "Lectura OCR")].slice(0, 6),
    },
    deltaGtq,
  };
}

function simulatePayoff(
  principalGtq: number,
  monthlyPaymentGtq: number,
  monthlyRate = GT_CARD_MONTHLY_RATE
): { months: number; totalInterestGtq: number } {
  if (principalGtq <= 0) return { months: 0, totalInterestGtq: 0 };
  const safePayment = Math.max(monthlyPaymentGtq, principalGtq * monthlyRate + 50);
  let balance = principalGtq;
  let months = 0;
  let totalInterest = 0;

  while (balance > 0.01 && months < 120) {
    const interest = balance * monthlyRate;
    totalInterest += interest;
    balance = balance + interest - safePayment;
    months += 1;
  }

  return { months, totalInterestGtq: round2(totalInterest) };
}

export function computeDebtSnowballPreview(
  totalDebtGtq: number,
  extraMonthlyGtq: number
): DebtSnowballPreview {
  const baseMonthlyPayment = Math.max(420, round2(totalDebtGtq * 0.12));
  const base = simulatePayoff(totalDebtGtq, baseMonthlyPayment);
  const accelerated = simulatePayoff(totalDebtGtq, baseMonthlyPayment + Math.max(0, extraMonthlyGtq));

  return {
    baseMonths: base.months,
    acceleratedMonths: accelerated.months,
    monthsSaved: Math.max(0, base.months - accelerated.months),
    interestSavedGtq: round2(Math.max(0, base.totalInterestGtq - accelerated.totalInterestGtq)),
  };
}
