import {
  formatMoney,
  normalizeCurrencyCode,
  type FinanceAccountWithCycle,
  type FinanceUpcomingObligation,
} from "../types";
import { addDaysYmd, convertToBaseCurrency, round2 } from "./billing-cycle";

export interface CurrencyObligationBucket {
  currency: string;
  nativeTotal: number;
  equivalentInBase: number;
  fxRateToBase: number;
}

export interface ObligationScenarioTotals {
  byCurrency: CurrencyObligationBucket[];
  totalInBase: number;
}

export interface PendingVariableObligationRef {
  title: string;
  currency: string;
  dueDate: string;
}

export interface EstimatedVariableObligationRef {
  title: string;
  amount: number;
  currency: string;
  dueDate: string;
}

export interface UpcomingObligationsWindowSummary {
  horizonDays: number;
  label: string;
  untilDate: string;
  itemCount: number;
  hasCreditCard: boolean;
  contado: ObligationScenarioTotals;
  minimum: ObligationScenarioTotals;
  nonCard: ObligationScenarioTotals;
  pendingVariableItems: PendingVariableObligationRef[];
  estimatedVariableItems: EstimatedVariableObligationRef[];
  cardsMissingMinimum: string[];
}

const DEFAULT_UPCOMING_HORIZONS = [7, 14, 30] as const;

function addNativeAmount(
  map: Map<string, number>,
  rawCurrency: string | null | undefined,
  amount: number,
  fallbackCurrency: string
): void {
  if (!Number.isFinite(amount) || amount <= 0) return;
  const code = normalizeCurrencyCode(rawCurrency, fallbackCurrency);
  map.set(code, round2((map.get(code) ?? 0) + amount));
}

function finalizeScenarioTotals(
  nativeMap: Map<string, number>,
  baseCurrency: string,
  fxRates: Record<string, number>
): ObligationScenarioTotals {
  const normBase = normalizeCurrencyCode(baseCurrency, "GTQ");
  const byCurrency: CurrencyObligationBucket[] = [...nativeMap.entries()]
    .map(([currency, nativeTotal]) => {
      const conv = convertToBaseCurrency(nativeTotal, currency, normBase, fxRates);
      return {
        currency,
        nativeTotal: round2(nativeTotal),
        equivalentInBase: conv.amountInBase,
        fxRateToBase: conv.fxRateToBase,
      };
    })
    .sort((a, b) => {
      if (a.currency === normBase && b.currency !== normBase) return -1;
      if (b.currency === normBase && a.currency !== normBase) return 1;
      if (b.equivalentInBase !== a.equivalentInBase) {
        return b.equivalentInBase - a.equivalentInBase;
      }
      return a.currency.localeCompare(b.currency);
    });

  const totalInBase = round2(
    byCurrency.reduce((sum, bucket) => sum + bucket.equivalentInBase, 0)
  );

  return { byCurrency, totalInBase };
}

/**
 * Pure deterministic multi-currency aggregator for unpaid upcoming financial obligations.
 *
 * Groups commitments by native currency across standard time windows (default 7d, 14d, 30d)
 * and computes exact Contado, Minimum-only, and Non-Card scenarios so Colibrí never has to
 * perform mental arithmetic or cross-currency conversions.
 */
export function computeUpcomingObligationsWindows(params: {
  obligations: FinanceUpcomingObligation[];
  today: string;
  baseCurrency: string;
  fxRates: Record<string, number>;
  horizons?: readonly number[];
}): UpcomingObligationsWindowSummary[] {
  const { obligations, today, fxRates } = params;
  const normBase = normalizeCurrencyCode(params.baseCurrency, "GTQ");
  const horizons = params.horizons ?? DEFAULT_UPCOMING_HORIZONS;

  const unpaid = obligations.filter(
    (u) => !u.isPaid && u.kind !== "card_cutoff"
  );

  return horizons.map((horizonDays) => {
    const inWindow = unpaid.filter((u) => u.daysUntil <= horizonDays);
    const contadoMap = new Map<string, number>();
    const minimumMap = new Map<string, number>();
    const nonCardMap = new Map<string, number>();

    let hasCreditCard = false;
    const pendingVariableItems: PendingVariableObligationRef[] = [];
    const estimatedVariableItems: EstimatedVariableObligationRef[] = [];
    const cardsMissingMinimum: string[] = [];

    for (const u of inWindow) {
      if (u.kind === "card_payment") {
        hasCreditCard = true;
        const primaryDue = Math.max(0, Number(u.amount) || 0);
        const hasSec = Boolean(
          u.secondaryCurrency && (u.secondaryAmount ?? 0) > 0
        );
        const secondaryDue = hasSec
          ? Math.max(0, Number(u.secondaryAmount) || 0)
          : 0;

        addNativeAmount(contadoMap, u.currency, primaryDue, normBase);
        if (hasSec && u.secondaryCurrency) {
          addNativeAmount(contadoMap, u.secondaryCurrency, secondaryDue, normBase);
        }

        if (!u.isMinimumPaid) {
          const primaryMin = Math.max(0, Number(u.minimumAmount ?? 0) || 0);
          const secondaryMin = u.secondaryCurrency
            ? Math.max(0, Number(u.secondaryMinimumAmount ?? 0) || 0)
            : 0;
          const hasConfiguredMin = primaryMin > 0 || secondaryMin > 0;
          const hasAnyDue = primaryDue > 0 || secondaryDue > 0;

          if (hasConfiguredMin) {
            addNativeAmount(minimumMap, u.currency, primaryMin, normBase);
            if (u.secondaryCurrency && secondaryMin > 0) {
              addNativeAmount(minimumMap, u.secondaryCurrency, secondaryMin, normBase);
            }
          } else if (hasAnyDue) {
            // Conservative floor: never silently understate an unpaid card with no minimum configured as 0
            addNativeAmount(minimumMap, u.currency, primaryDue, normBase);
            if (hasSec && u.secondaryCurrency) {
              addNativeAmount(minimumMap, u.secondaryCurrency, secondaryDue, normBase);
            }
            cardsMissingMinimum.push(u.title);
          }
        }
        continue;
      }

      const amt = Math.max(0, Number(u.amount) || 0);
      const itemCur = normalizeCurrencyCode(u.currency, normBase);

      if (u.kind === "recurring_due" && u.isVariable) {
        if (amt <= 0) {
          pendingVariableItems.push({
            title: u.title,
            currency: itemCur,
            dueDate: u.dueDate,
          });
          continue;
        }
        estimatedVariableItems.push({
          title: u.title,
          amount: round2(amt),
          currency: itemCur,
          dueDate: u.dueDate,
        });
      }

      addNativeAmount(contadoMap, itemCur, amt, normBase);
      addNativeAmount(minimumMap, itemCur, amt, normBase);
      addNativeAmount(nonCardMap, itemCur, amt, normBase);
    }

    return {
      horizonDays,
      label: `proximos_${horizonDays}d`,
      untilDate: addDaysYmd(today, horizonDays),
      itemCount: inWindow.length,
      hasCreditCard,
      contado: finalizeScenarioTotals(contadoMap, normBase, fxRates),
      minimum: finalizeScenarioTotals(minimumMap, normBase, fxRates),
      nonCard: finalizeScenarioTotals(nonCardMap, normBase, fxRates),
      pendingVariableItems,
      estimatedVariableItems,
      cardsMissingMinimum,
    };
  });
}

function formatScenarioTotals(
  totals: ObligationScenarioTotals,
  baseCurrency: string
): string {
  const normBase = normalizeCurrencyCode(baseCurrency, "GTQ");
  if (totals.byCurrency.length === 0) {
    return formatMoney(0, normBase);
  }
  const parts = totals.byCurrency.map((bucket) =>
    bucket.currency === normBase
      ? `${bucket.currency}: ${formatMoney(bucket.nativeTotal, bucket.currency)}`
      : `${bucket.currency}: ${formatMoney(bucket.nativeTotal, bucket.currency)} (≈ ${formatMoney(bucket.equivalentInBase, normBase)})`
  );
  return `${parts.join(" + ")} => TOTAL: ${formatMoney(totals.totalInBase, normBase)}`;
}

/**
 * Formats the deterministic `FINANCE_UPCOMING_TOTALS` block injected into Colibrí's prompt context.
 * Returns null if there are no unpaid upcoming obligations across any window.
 */
export function formatUpcomingTotalsBlock(
  windows: UpcomingObligationsWindowSummary[],
  baseCurrency: string,
  fxRates: Record<string, number>
): string | null {
  if (windows.every((w) => w.itemCount === 0)) return null;

  const normBase = normalizeCurrencyCode(baseCurrency, "GTQ");
  const fxEntries = Object.entries(fxRates)
    .filter(([code, rate]) => normalizeCurrencyCode(code, normBase) !== normBase && rate > 0)
    .map(([code, rate]) => `1 ${normalizeCurrencyCode(code, normBase)}=${formatMoney(rate, normBase)}`);
  const fxHeader = fxEntries.length > 0 ? `, ${fxEntries.join(", ")}` : "";

  const lines: string[] = [
    `FINANCE_UPCOMING_TOTALS (base=${normBase}${fxHeader}; pagos pendientes sin marcar pagados; saldos en distintas monedas SE SUMAN, NO son equivalentes entre sí):`,
  ];

  for (const w of windows) {
    const countLabel = w.itemCount === 1 ? "1 pago" : `${w.itemCount} pagos`;
    if (w.itemCount === 0) {
      lines.push(`- ${w.label} (hasta ${w.untilDate}, 0 pagos): ${formatMoney(0, normBase)}`);
      continue;
    }

    const segments: string[] = [];
    if (w.hasCreditCard) {
      segments.push(`CONTADO=[${formatScenarioTotals(w.contado, normBase)}]`);
      segments.push(
        `SOLO_MINIMO_TARJETAS=[${formatScenarioTotals(w.minimum, normBase)}]`
      );
      segments.push(`SIN_TARJETAS=[${formatScenarioTotals(w.nonCard, normBase)}]`);
    } else {
      segments.push(`TOTAL=[${formatScenarioTotals(w.contado, normBase)}]`);
    }

    if (w.pendingVariableItems.length > 0) {
      const vars = w.pendingVariableItems
        .map((v) => `${v.title} (${v.currency}, ${v.dueDate})`)
        .join(", ");
      segments.push(`variables_sin_monto=[${vars}]`);
    }

    if (w.estimatedVariableItems.length > 0) {
      const est = w.estimatedVariableItems
        .map((v) => `${v.title} ~${formatMoney(v.amount, v.currency)}`)
        .join(", ");
      segments.push(`variables_estimadas_incluidas=[${est}]`);
    }

    if (w.cardsMissingMinimum.length > 0) {
      segments.push(
        `tarjetas_sin_minimo_registrado=[${w.cardsMissingMinimum.join(", ")}]`
      );
    }

    lines.push(
      `- ${w.label} (hasta ${w.untilDate}, ${countLabel}): ${segments.join(" | ")}`
    );
  }

  return lines.join("\n");
}

function formatDueOffsetLabel(daysUntil: number): string {
  if (daysUntil < 0) return `vencido hace ${Math.abs(daysUntil)}d`;
  if (daysUntil === 0) return "vence HOY";
  return `en ${daysUntil}d`;
}

/**
 * Formats a single upcoming obligation line preserving bimonetary credit card pockets,
 * Contado vs Minimum separation, base-currency equivalents, and variable bill state.
 */
export function formatUpcomingObligationLine(
  ob: FinanceUpcomingObligation,
  baseCurrency: string,
  fxRates: Record<string, number>
): string {
  const normBase = normalizeCurrencyCode(baseCurrency, "GTQ");
  const dueTag = formatDueOffsetLabel(ob.daysUntil);

  if (ob.kind === "card_payment") {
    const pCur = normalizeCurrencyCode(ob.currency, normBase);
    const pAmt = Math.max(0, Number(ob.amount) || 0);
    const sCur = ob.secondaryCurrency
      ? normalizeCurrencyCode(ob.secondaryCurrency, "USD")
      : null;
    const hasSec = Boolean(sCur && (ob.secondaryAmount ?? 0) > 0);
    const sAmt = hasSec ? Math.max(0, Number(ob.secondaryAmount) || 0) : 0;

    const contadoBase = round2(
      convertToBaseCurrency(pAmt, pCur, normBase, fxRates).amountInBase +
        (hasSec && sCur
          ? convertToBaseCurrency(sAmt, sCur, normBase, fxRates).amountInBase
          : 0)
    );

    let contadoPart: string;
    if (hasSec && sCur) {
      contadoPart = `${formatMoney(pAmt, pCur)} + ${formatMoney(sAmt, sCur)} (= ${formatMoney(contadoBase, normBase)} total)`;
    } else if (pCur !== normBase) {
      contadoPart = `${formatMoney(pAmt, pCur)} (≈ ${formatMoney(contadoBase, normBase)})`;
    } else {
      contadoPart = formatMoney(pAmt, pCur);
    }

    let minPart = "";
    if (ob.isMinimumPaid) {
      minPart = " | MÍNIMO: YA PAGADO";
    } else {
      const pMin = Math.max(0, Number(ob.minimumAmount ?? 0) || 0);
      const hasSecMin = Boolean(sCur && (ob.secondaryMinimumAmount ?? 0) > 0);
      const sMin = hasSecMin ? Math.max(0, Number(ob.secondaryMinimumAmount) || 0) : 0;
      if (pMin > 0 || sMin > 0) {
        const minBase = round2(
          convertToBaseCurrency(pMin, pCur, normBase, fxRates).amountInBase +
            (hasSecMin && sCur
              ? convertToBaseCurrency(sMin, sCur, normBase, fxRates).amountInBase
              : 0)
        );
        if (pMin > 0 && hasSecMin && sCur) {
          minPart = ` | MÍNIMO: ${formatMoney(pMin, pCur)} + ${formatMoney(sMin, sCur)} (= ${formatMoney(minBase, normBase)} total)`;
        } else if (hasSecMin && sCur) {
          minPart = ` | MÍNIMO: ${formatMoney(sMin, sCur)} (≈ ${formatMoney(minBase, normBase)})`;
        } else if (pCur !== normBase) {
          minPart = ` | MÍNIMO: ${formatMoney(pMin, pCur)} (≈ ${formatMoney(minBase, normBase)})`;
        } else {
          minPart = ` | MÍNIMO: ${formatMoney(pMin, pCur)}`;
        }
      }
    }

    return `- ${ob.dueDate} (${dueTag}) [TARJETA]: ${ob.title} · CONTADO: ${contadoPart}${minPart}`;
  }

  const cur = normalizeCurrencyCode(ob.currency, normBase);
  const amt = Math.max(0, Number(ob.amount) || 0);

  if (ob.kind === "recurring_due" && ob.isVariable) {
    if (amt <= 0) {
      return `- ${ob.dueDate} (${dueTag}) [VARIABLE]: ${ob.title} · Variable (${cur}, monto pendiente)`;
    }
    const equiv =
      cur !== normBase
        ? ` (≈ ${formatMoney(convertToBaseCurrency(amt, cur, normBase, fxRates).amountInBase, normBase)})`
        : "";
    return `- ${ob.dueDate} (${dueTag}) [VARIABLE]: ${ob.title} · Variable est. ~${formatMoney(amt, cur)}${equiv}`;
  }

  const tag = ob.kind === "debt_due" ? "DEUDA" : "RECURRENTE";
  const label =
    ob.kind === "debt_due" && ob.subtitle
      ? `${ob.title} (${ob.subtitle})`
      : ob.title;
  const equiv =
    cur !== normBase && amt > 0
      ? ` (≈ ${formatMoney(convertToBaseCurrency(amt, cur, normBase, fxRates).amountInBase, normBase)})`
      : "";
  return `- ${ob.dueDate} (${dueTag}) [${tag}]: ${label} · ${formatMoney(amt, cur)}${equiv}`;
}

/**
 * Formats a `FINANCE_ACCOUNTS` context line with explicit additive totals on bimonetary
 * credit cards and base equivalents on foreign-currency accounts.
 */
export function formatFinanceAccountContextLine(
  a: FinanceAccountWithCycle,
  baseCurrency: string,
  fxRates: Record<string, number>,
  options?: {
    monthExpensesPrimary?: number;
    monthExpensesSecondary?: number;
  }
): string {
  const normBase = normalizeCurrencyCode(baseCurrency, "GTQ");
  const pCur = normalizeCurrencyCode(a.currency, normBase);
  const sCur = a.secondary_currency
    ? normalizeCurrencyCode(a.secondary_currency, "USD")
    : null;
  const last4Part = a.last4 ? `|last4=${a.last4}` : "";

  const balanceLabel =
    a.account_type === "credit_card" || a.account_type === "loan"
      ? "deuda="
      : "saldo=";

  let balancePart: string;
  if (sCur) {
    const secBal = a.secondary_balance ?? 0;
    const combinedBase = round2(
      convertToBaseCurrency(a.current_balance, pCur, normBase, fxRates).amountInBase +
        convertToBaseCurrency(secBal, sCur, normBase, fxRates).amountInBase
    );
    balancePart = `${formatMoney(a.current_balance, pCur)} + ${formatMoney(secBal, sCur)} (= ${formatMoney(combinedBase, normBase)} total)`;
  } else if (pCur !== normBase && a.current_balance !== 0) {
    const inBase = convertToBaseCurrency(a.current_balance, pCur, normBase, fxRates).amountInBase;
    balancePart = `${formatMoney(a.current_balance, pCur)} (≈ ${formatMoney(inBase, normBase)})`;
  } else {
    balancePart = formatMoney(a.current_balance, pCur);
  }

  let contadoPart = "";
  if (
    a.account_type === "credit_card" &&
    (a.statement_balance !== null || a.secondary_statement_balance !== null)
  ) {
    const pContado = a.statement_balance ?? a.current_balance;
    if (sCur) {
      const sContado = a.secondary_statement_balance ?? a.secondary_balance ?? 0;
      const contadoBase = round2(
        convertToBaseCurrency(pContado, pCur, normBase, fxRates).amountInBase +
          convertToBaseCurrency(sContado, sCur, normBase, fxRates).amountInBase
      );
      contadoPart = ` contado=${formatMoney(pContado, pCur)} + ${formatMoney(sContado, sCur)} (= ${formatMoney(contadoBase, normBase)} total)`;
    } else if (pCur !== normBase) {
      const contadoBase = convertToBaseCurrency(pContado, pCur, normBase, fxRates).amountInBase;
      contadoPart = ` contado=${formatMoney(pContado, pCur)} (≈ ${formatMoney(contadoBase, normBase)})`;
    } else {
      contadoPart = ` contado=${formatMoney(pContado, pCur)}`;
    }
  }

  let minPart = "";
  if (
    a.account_type === "credit_card" &&
    ((a.minimum_payment ?? 0) > 0 || (a.secondary_minimum_payment ?? 0) > 0)
  ) {
    const pMin = a.minimum_payment ?? 0;
    const sMin = sCur ? a.secondary_minimum_payment ?? 0 : 0;
    if (sCur) {
      const minBase = round2(
        convertToBaseCurrency(pMin, pCur, normBase, fxRates).amountInBase +
          convertToBaseCurrency(sMin, sCur, normBase, fxRates).amountInBase
      );
      minPart = ` min=${formatMoney(pMin, pCur)} + ${formatMoney(sMin, sCur)} (= ${formatMoney(minBase, normBase)} total)`;
    } else if (pCur !== normBase) {
      const minBase = convertToBaseCurrency(pMin, pCur, normBase, fxRates).amountInBase;
      minPart = ` min=${formatMoney(pMin, pCur)} (≈ ${formatMoney(minBase, normBase)})`;
    } else {
      minPart = ` min=${formatMoney(pMin, pCur)}`;
    }
  }

  let monthExpPart = "";
  if (a.account_type === "credit_card") {
    const expPrimary = round2(Math.max(0, Number(options?.monthExpensesPrimary ?? 0) || 0));
    const expSecondary = sCur
      ? round2(Math.max(0, Number(options?.monthExpensesSecondary ?? 0) || 0))
      : 0;
    if (expPrimary > 0 || expSecondary > 0) {
      monthExpPart =
        sCur && expSecondary > 0
          ? expPrimary > 0
            ? ` gastos_mes=${formatMoney(expPrimary, pCur)} + ${formatMoney(expSecondary, sCur)}`
            : ` gastos_mes=${formatMoney(expSecondary, sCur)}`
          : ` gastos_mes=${formatMoney(expPrimary, pCur)}`;
    } else if (a.cycle?.needsFreshStatementCapture) {
      monthExpPart = ` gastos_mes=${formatMoney(0, pCur)}`;
    }
  }

  const availPart =
    a.account_type === "credit_card" &&
    a.available_credit !== null &&
    a.available_credit !== undefined
      ? ` disp=${formatMoney(a.available_credit, pCur)}${sCur && a.secondary_available_credit !== null && a.secondary_available_credit !== undefined ? `/${formatMoney(a.secondary_available_credit, sCur)}` : ""}${a.available_credit <= 0 ? " (SOBREGIRADA)" : ""}`
      : "";

  const cyclePart = a.cycle
    ? ` corte=día${a.cut_off_day ?? "?"} pago=día${a.payment_due_day ?? "?"} (${a.cycle.isPaidThisCycle ? "PAGADA" : a.cycle.isMinimumPaidThisCycle ? "MIN_PAGADO" : a.cycle.nextDueDate ? `vence ${a.cycle.nextDueDate} en ${a.cycle.daysUntilDue}d` : "sin fecha"}${a.cycle.needsFreshStatementCapture ? "|FALTA_CAPTURA_CORTE" : ""})${a.credit_limit ? ` lim=${formatMoney(a.credit_limit, pCur)}` : ""}`
    : "";

  return `- [${a.id.slice(0, 8)}|${a.account_type}${last4Part}] ${a.name}: ${balanceLabel}${balancePart}${availPart}${contadoPart}${minPart}${monthExpPart}${cyclePart}`;
}
