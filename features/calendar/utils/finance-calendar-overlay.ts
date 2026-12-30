import { addDays, addMonths, format } from "date-fns";
import { parseLocalDate } from "@/lib/plan-calendar";
import type { FinanceTabId } from "@/features/finance-saas/navigation";
import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceOverviewPayload,
  type FinanceRecurringFrequency,
} from "@/features/finance/types";
import { convertToBaseCurrency, round2 } from "@/features/finance/engine/billing-cycle";
import type { CalendarEvent } from "../types";
import { combineLocalDateAndTimeToIso, toLocalDateKey } from "./calendar-math";

export type FinanceCalendarKind =
  | "card_due"
  | "card_cutoff"
  | "recurring_bill"
  | "debt_due"
  | "receivable";

export interface FinanceCalendarItemMeta {
  id: string;
  kind: FinanceCalendarKind;
  kindLabel: string;
  actionLabel: string;
  targetTab: FinanceTabId;
  amountLabel: string | null;
  amountInBase: number;
  isIncome: boolean;
  isPaid: boolean;
  dueDateYmd: string;
  sourceRef: string;
}

export interface FinanceCalendarProjectedItem {
  event: CalendarEvent;
  meta: FinanceCalendarItemMeta;
}

function clampDayInMonth(year: number, monthIndex0: number, day: number): string {
  const lastDay = new Date(year, monthIndex0 + 1, 0).getDate();
  const safeDay = Math.max(1, Math.min(lastDay, Math.round(day)));
  return `${year}-${String(monthIndex0 + 1).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
}

function listYearMonthsInRange(startYmd: string, endYmd: string): Array<{ year: number; month0: number }> {
  const s = parseLocalDate(startYmd);
  const e = parseLocalDate(endYmd);
  const out: Array<{ year: number; month0: number }> = [];
  let cursor = new Date(s.getFullYear(), s.getMonth(), 1);
  const limit = new Date(e.getFullYear(), e.getMonth(), 1);
  let guard = 0;
  while (cursor <= limit && guard < 18) {
    out.push({ year: cursor.getFullYear(), month0: cursor.getMonth() });
    cursor = addMonths(cursor, 1);
    guard += 1;
  }
  return out;
}

function stepRecurringDate(currentYmd: string, freq: FinanceRecurringFrequency, billingDay: number | null): string {
  const base = parseLocalDate(currentYmd);
  if (freq === "weekly") {
    return format(addDays(base, 7), "yyyy-MM-dd");
  }
  if (freq === "biweekly") {
    return format(addDays(base, 14), "yyyy-MM-dd");
  }
  const monthStep = freq === "quarterly" ? 3 : freq === "yearly" ? 12 : 1;
  const nextMonth = addMonths(base, monthStep);
  const targetDay = billingDay ?? base.getDate();
  return clampDayInMonth(nextMonth.getFullYear(), nextMonth.getMonth(), targetDay);
}

function makeSyntheticEvent(params: {
  id: string;
  userId: string;
  title: string;
  ymd: string;
  notes: string;
  sourceRef: string;
  isPaid: boolean;
}): CalendarEvent {
  const startsAt = combineLocalDateAndTimeToIso(params.ymd, "00:00");
  const endsAt = combineLocalDateAndTimeToIso(params.ymd, "23:59");
  return {
    id: params.id,
    user_id: params.userId,
    title: params.title,
    starts_at: startsAt,
    ends_at: endsAt,
    all_day: true,
    category: "finanzas",
    location: "",
    notes: params.notes,
    status: params.isPaid ? "COMPLETED" : "CONFIRMED",
    reminder_minutes_before: null,
    remind_at: null,
    reminder_status: "NONE",
    reminded_at: null,
    recurrence_group_id: null,
    source: "AGENT",
    source_ref: params.sourceRef,
    created_at: startsAt,
    updated_at: startsAt,
  };
}

/**
 * Projects live financial payment deadlines, credit card cut-offs, recurring bills,
 * personal debts, and expected collections across `[windowStartYmd, windowEndYmd]`.
 * Runs 100% client-side from `FinanceOverviewPayload` with zero extra API calls.
 */
export function buildFinanceCalendarItems(
  overview: FinanceOverviewPayload | null | undefined,
  windowStartYmd: string,
  windowEndYmd: string
): FinanceCalendarProjectedItem[] {
  if (!overview) return [];
  const baseCur = overview.preferences?.base_currency || "GTQ";
  const fxRates = overview.preferences?.fx_rates ?? { USD: 7.75 };
  const userId = overview.preferences?.user_id || "";
  const months = listYearMonthsInRange(windowStartYmd, windowEndYmd);
  const items: FinanceCalendarProjectedItem[] = [];

  // 1) Credit cards: cut-off & payment due dates across visible months
  for (const acc of overview.accounts) {
    if (acc.account_type !== "credit_card" || !acc.is_active) continue;
    const cardName = formatAccountDisplayName(acc);
    const primaryAmt =
      acc.statement_balance !== null && acc.statement_balance > 0
        ? acc.statement_balance
        : Math.max(0, acc.current_balance);
    const secCur = acc.secondary_currency || null;
    const secAmt = secCur
      ? acc.secondary_statement_balance !== null &&
        acc.secondary_statement_balance !== undefined &&
        acc.secondary_statement_balance > 0
        ? acc.secondary_statement_balance
        : Math.max(0, acc.secondary_balance ?? 0)
      : 0;

    const totalInBase = round2(
      convertToBaseCurrency(primaryAmt, acc.currency, baseCur, fxRates).amountInBase +
        (secCur && secAmt > 0
          ? convertToBaseCurrency(secAmt, secCur, baseCur, fxRates).amountInBase
          : 0)
    );

    const amountParts: string[] = [];
    if (primaryAmt > 0) amountParts.push(formatMoney(primaryAmt, acc.currency));
    if (secCur && secAmt > 0) amountParts.push(formatMoney(secAmt, secCur));
    const amountLabel = amountParts.length > 0 ? amountParts.join(" + ") : null;

    for (const { year, month0 } of months) {
      const cycleKey = `${year}-${String(month0 + 1).padStart(2, "0")}`;

      if (acc.cut_off_day) {
        const cutYmd = clampDayInMonth(year, month0, acc.cut_off_day);
        if (cutYmd >= windowStartYmd && cutYmd <= windowEndYmd) {
          const id = `fin-proj:card-cutoff:${acc.id}:${cutYmd}`;
          const sourceRef = `fin:card-cutoff:${acc.id}`;
          items.push({
            event: makeSyntheticEvent({
              id,
              userId,
              title: `Corte · ${cardName}`,
              ymd: cutYmd,
              notes:
                "Fecha de corte de tu tarjeta. Las compras hechas después pasan al siguiente estado de cuenta.",
              sourceRef,
              isPaid: false,
            }),
            meta: {
              id,
              kind: "card_cutoff",
              kindLabel: "Corte tarjeta",
              actionLabel: "Ver tarjeta",
              targetTab: "tarjetas",
              amountLabel: null,
              amountInBase: 0,
              isIncome: false,
              isPaid: false,
              dueDateYmd: cutYmd,
              sourceRef,
            },
          });
        }
      }

      if (acc.payment_due_day) {
        const dueYmd = clampDayInMonth(year, month0, acc.payment_due_day);
        if (dueYmd >= windowStartYmd && dueYmd <= windowEndYmd) {
          const isPaid = Boolean(
            acc.last_paid_cycle_key && acc.last_paid_cycle_key === cycleKey
          );
          const id = `fin-proj:card-due:${acc.id}:${dueYmd}`;
          const sourceRef = `fin:card:${acc.id}`;
          const minParts: string[] = [];
          if (acc.minimum_payment && acc.minimum_payment > 0) {
            minParts.push(formatMoney(acc.minimum_payment, acc.currency));
          }
          if (
            secCur &&
            acc.secondary_minimum_payment &&
            acc.secondary_minimum_payment > 0
          ) {
            minParts.push(formatMoney(acc.secondary_minimum_payment, secCur));
          }
          const notes = [
            amountLabel ? `Saldo/contado: ${amountLabel}` : "Sin deuda pendiente registrada",
            minParts.length > 0 ? `Pago mínimo: ${minParts.join(" + ")}` : null,
          ]
            .filter(Boolean)
            .join(" · ");

          items.push({
            event: makeSyntheticEvent({
              id,
              userId,
              title: `Pago tarjeta · ${cardName}`,
              ymd: dueYmd,
              notes,
              sourceRef,
              isPaid,
            }),
            meta: {
              id,
              kind: "card_due",
              kindLabel: "Pago tarjeta",
              actionLabel: isPaid ? "Ver tarjeta" : "Ir a pagar",
              targetTab: "tarjetas",
              amountLabel,
              amountInBase: totalInBase,
              isIncome: false,
              isPaid,
              dueDateYmd: dueYmd,
              sourceRef,
            },
          });
        }
      }
    }
  }

  // 2) Recurring bills, subscriptions, installments & recurring incomes
  for (const rec of overview.recurring) {
    if (rec.status !== "active" || !rec.next_due_date) continue;
    const isIncome = rec.kind === "income";
    const effAmt = rec.amount !== null && rec.amount > 0 ? rec.amount : rec.effectiveAmount;
    const amountLabel =
      rec.amount !== null && rec.amount > 0
        ? formatMoney(rec.amount, rec.currency)
        : rec.isVariable
          ? effAmt > 0
            ? `~${formatMoney(effAmt, rec.currency)} (var)`
            : "Monto variable"
          : null;
    const amtInBase =
      effAmt > 0
        ? round2(convertToBaseCurrency(effAmt, rec.currency, baseCur, fxRates).amountInBase)
        : 0;

    let cursorYmd = rec.next_due_date;
    let guard = 0;
    while (cursorYmd <= windowEndYmd && guard < 24) {
      if (cursorYmd >= windowStartYmd) {
        const id = `fin-proj:rec:${rec.id}:${cursorYmd}`;
        const sourceRef = `fin:rec:${rec.id}`;
        const isPaid = Boolean(rec.last_paid_date && rec.last_paid_date === cursorYmd);
        items.push({
          event: makeSyntheticEvent({
            id,
            userId,
            title: isIncome ? `Cobro · ${rec.name}` : `Pago · ${rec.name}`,
            ymd: cursorYmd,
            notes: [
              amountLabel ? `Monto: ${amountLabel}` : null,
              rec.accountLabel ? `Cuenta: ${rec.accountLabel}` : null,
              rec.notes?.trim() || null,
            ]
              .filter(Boolean)
              .join(" · "),
            sourceRef,
            isPaid,
          }),
          meta: {
            id,
            kind: isIncome ? "receivable" : "recurring_bill",
            kindLabel: isIncome ? "Cobro fijo" : "Pago fijo",
            actionLabel: isIncome ? "Ir a cobrar" : "Ir a pagar",
            targetTab: isIncome ? "cobrar" : "suscripciones",
            amountLabel,
            amountInBase: amtInBase,
            isIncome,
            isPaid,
            dueDateYmd: cursorYmd,
            sourceRef,
          },
        });
      }
      const nextYmd = stepRecurringDate(cursorYmd, rec.frequency, rec.billing_day);
      if (nextYmd <= cursorYmd) break;
      cursorYmd = nextYmd;
      guard += 1;
    }
  }

  // 3) Personal debts / loans with a due date
  for (const debt of overview.debts) {
    if (debt.status === "paid" || !debt.due_date) continue;
    if (debt.due_date < windowStartYmd || debt.due_date > windowEndYmd) continue;
    const dueAmt =
      debt.monthly_payment && debt.monthly_payment > 0
        ? Math.min(debt.monthly_payment, debt.remaining_balance)
        : debt.remaining_balance;
    const amountLabel = formatMoney(dueAmt, debt.currency);
    const amountInBase = round2(
      convertToBaseCurrency(dueAmt, debt.currency, baseCur, fxRates).amountInBase
    );
    const id = `fin-proj:debt:${debt.id}:${debt.due_date}`;
    const sourceRef = `fin:debt:${debt.id}`;

    items.push({
      event: makeSyntheticEvent({
        id,
        userId,
        title: `Deuda · ${debt.creditor}`,
        ymd: debt.due_date,
        notes: `${debt.title || debt.creditor} · Pendiente: ${formatMoney(debt.remaining_balance, debt.currency)}`,
        sourceRef,
        isPaid: false,
      }),
      meta: {
        id,
        kind: "debt_due",
        kindLabel: "Deuda",
        actionLabel: "Ir a deudas",
        targetTab: "deudas",
        amountLabel,
        amountInBase,
        isIncome: false,
        isPaid: false,
        dueDateYmd: debt.due_date,
        sourceRef,
      },
    });
  }

  // 4) Receivables (money owed to the user) with an expected date
  for (const rcv of overview.receivables ?? []) {
    if (rcv.status === "collected" || !rcv.expected_date) continue;
    if (rcv.expected_date < windowStartYmd || rcv.expected_date > windowEndYmd) continue;
    const amountLabel = formatMoney(rcv.remaining_amount, rcv.currency);
    const amountInBase = round2(
      convertToBaseCurrency(rcv.remaining_amount, rcv.currency, baseCur, fxRates).amountInBase
    );
    const id = `fin-proj:rcv:${rcv.id}:${rcv.expected_date}`;
    const sourceRef = `fin:receivable:${rcv.id}`;

    items.push({
      event: makeSyntheticEvent({
        id,
        userId,
        title: `Cobro · ${rcv.client_name}`,
        ymd: rcv.expected_date,
        notes: `${rcv.project_title || rcv.client_name} · Pendiente: ${amountLabel}`,
        sourceRef,
        isPaid: false,
      }),
      meta: {
        id,
        kind: "receivable",
        kindLabel: "Por cobrar",
        actionLabel: "Ir a cobrar",
        targetTab: "cobrar",
        amountLabel,
        amountInBase,
        isIncome: true,
        isPaid: false,
        dueDateYmd: rcv.expected_date,
        sourceRef,
      },
    });
  }

  return items;
}

/**
 * Merges real user `calendar_events` with live projected financial items while
 * suppressing static `fin:*` mirror rows so no payment or collection ever appears twice.
 */
export function mergeCalendarWithFinanceOverlay(
  calendarEvents: readonly CalendarEvent[],
  projectedItems: readonly FinanceCalendarProjectedItem[]
): {
  mergedEvents: CalendarEvent[];
  financeMetaByEventId: Record<string, FinanceCalendarItemMeta>;
} {
  const financeMetaByEventId: Record<string, FinanceCalendarItemMeta> = {};
  const projectedEvents: CalendarEvent[] = [];

  for (const item of projectedItems) {
    financeMetaByEventId[item.event.id] = item.meta;
    projectedEvents.push(item.event);
  }

  const nonDuplicatePersonal = calendarEvents.filter((ev) => {
    const ref = (ev.source_ref ?? "").trim();
    // Static financial mirror rows (`fin:card:...`, `fin:rec:...`, `fin:debt:...`, `fin:receivable:...`)
    // are superseded by the richer live multi-month financial projection overlay.
    if (ref.startsWith("fin:")) {
      return false;
    }
    return true;
  });

  const mergedEvents = [...nonDuplicatePersonal, ...projectedEvents].sort(
    (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)
  );

  return { mergedEvents, financeMetaByEventId };
}

export interface CalendarMonthSummary {
  paymentCount: number;
  paymentTotalInBase: number;
  collectionCount: number;
  collectionTotalInBase: number;
  personalEventCount: number;
  baseCurrency: string;
}

export function summarizeCalendarMonth(
  mergedEvents: readonly CalendarEvent[],
  financeMetaByEventId: Record<string, FinanceCalendarItemMeta>,
  monthYm: string,
  baseCurrency = "GTQ"
): CalendarMonthSummary {
  let paymentCount = 0;
  let paymentTotalInBase = 0;
  let collectionCount = 0;
  let collectionTotalInBase = 0;
  let personalEventCount = 0;

  for (const ev of mergedEvents) {
    if (ev.status === "CANCELLED") continue;
    const dayKey = toLocalDateKey(ev.starts_at);
    if (!dayKey.startsWith(`${monthYm}-`)) continue;

    const meta = financeMetaByEventId[ev.id];
    if (!meta) {
      personalEventCount += 1;
      continue;
    }

    if (meta.kind === "card_cutoff") continue;
    if (meta.isIncome) {
      collectionCount += 1;
      if (!meta.isPaid) collectionTotalInBase += meta.amountInBase;
    } else {
      paymentCount += 1;
      if (!meta.isPaid) paymentTotalInBase += meta.amountInBase;
    }
  }

  return {
    paymentCount,
    paymentTotalInBase: round2(paymentTotalInBase),
    collectionCount,
    collectionTotalInBase: round2(collectionTotalInBase),
    personalEventCount,
    baseCurrency,
  };
}
