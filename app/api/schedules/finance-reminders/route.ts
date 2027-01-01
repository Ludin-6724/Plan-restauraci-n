import { handleSchedule } from "@vercel/schedules";
import { metric } from "@vercel/functions";
import { createAdminClient } from "@/lib/supabase/admin";
import { isWebPushConfigured, sendPushToUser } from "@/lib/push/web-push";
import {
  formatAccountDisplayName,
  formatMoney,
  normalizeCurrencyCode,
  type FinanceAccount,
  type FinanceDebt,
  type FinanceInvoiceSource,
  type FinancePreferences,
  type FinanceReceivable,
  type FinanceRecurringItem,
  type FinanceSatDeclaration,
  type FinanceTransaction,
} from "@/features/finance/types";
import {
  computeCreditCardCycle,
  diffDaysYmd,
} from "@/features/finance/engine/billing-cycle";
import {
  computeSatMonthlySummary,
  evaluateSatReminderTriggersForDate,
  formatPeriodMonthLabelEs,
  getPreviousPeriodMonth,
  resolveRecurrenteHoldingAccount,
} from "@/features/finance/engine/sat-tax-summary";
import {
  buildWeeklyRecurringDigest,
  getWeekdayFromYmd,
} from "@/features/finance/engine/weekly-digest";
import { markRecurringItemPaid } from "@/features/finance/services/finance-repository";
import { getEligibleFinanceCronUserIds } from "@/features/finance-saas/services/saas-service";
import { evaluateSubscriptionAccess } from "@/features/finance-saas/utils/access-rules";
import {
  notifyCustomerAutoRenewUpcoming,
  notifyCustomerRenewalReminder,
} from "@/features/finance-saas/services/saas-notifications";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  type FinanceSubscription,
} from "@/features/finance-saas/types";
import { getConfiguredOwnerEmail, resolveOwnerUserId } from "@/lib/auth/owner";
import { isSmtpConfigured, sendEmail } from "@/lib/email/mailer";
import { renderColibriTransactionalEmail } from "@/lib/email/saas-email-template";
import { resolveFinanceOrigin } from "@/lib/pwa/app-surface";
import { listPendingFelPaymentsForOwner } from "@/features/sat-invoices/services/sat-invoices-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface LocalClock {
  localDate: string; // YYYY-MM-DD
  minutesOfDay: number;
  weekday: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
}

function getLocalClock(now: Date, timeZone: string): LocalClock {
  let tz = timeZone;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    tz = "America/Guatemala";
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const hourNum = Number(get("hour")) % 24;
  const minNum = Number(get("minute"));
  const localDate = `${get("year")}-${get("month")}-${get("day")}`;
  return {
    localDate,
    minutesOfDay: hourNum * 60 + minNum,
    weekday: getWeekdayFromYmd(localDate),
  };
}

function parseHHMM(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 8 * 60 + 30;
  return h * 60 + m;
}

function inWindow(nowMin: number, targetHHMM: string, windowMins: number): boolean {
  const diff = nowMin - parseHHMM(targetHHMM);
  return diff >= 0 && diff <= windowMins;
}

async function claimFinanceReminderSlot(params: {
  userId: string;
  targetKind:
    | "card_payment"
    | "card_cutoff"
    | "card_overlimit_pre_cutoff"
    | "recurring_due"
    | "debt_due"
    | "receivable_due"
    | "weekly_recurring_digest"
    | "saas_renewal_reminder"
    | "saas_pending_proof_sla"
    | "saas_auto_renew_notice"
    | "sat_tax_declaration"
    | "sat_pending_fel";
  targetId: string;
  cycleKey: string;
  daysBefore: number;
  title: string;
  body: string;
  actionUrl: string;
  executionId: string;
}): Promise<boolean> {
  const admin = createAdminClient();
  const { error } = await admin.from("finance_reminder_log").insert({
    user_id: params.userId,
    target_kind: params.targetKind,
    target_id: params.targetId,
    cycle_key: params.cycleKey,
    days_before: params.daysBefore,
    title: params.title,
    body: params.body,
    action_url: params.actionUrl,
    status: "SENT",
    execution_id: params.executionId,
  });

  if (error) {
    if (error.code === "23505") return false;
    console.warn("[finance-reminders] claim slot error:", error.message);
    return false;
  }
  return true;
}

/**
 * Private Vercel Schedule sweep (`schedule/v1beta`, every 30 minutes) over active
 * credit cards/loans and recurring subscriptions/installments.
 * Evaluates in each user's local timezone at their configured `reminder_hour_local`
 * (55-minute window absorbs Hobby jitter), claims idempotently via `finance_reminder_log`,
 * sends Web Push + triggers Realtime NotificationBell, and executes `auto_log` charges.
 */
export const POST = handleSchedule(async (metadata) => {
  const startedAt = performance.now();
  const now = new Date();

  if (now.getTime() - metadata.scheduledAt.getTime() > 50 * 60 * 1000) {
    return;
  }

  let cardAlertsSent = 0;
  let cutOffAlertsSent = 0;
  let overlimitAlertsSent = 0;
  let recurringAlertsSent = 0;
  let weeklyDigestsSent = 0;
  let debtAlertsSent = 0;
  let receivableAlertsSent = 0;
  let satTaxAlertsSent = 0;
  let autoLoggedCount = 0;

  try {
    const admin = createAdminClient();
    const [cardsRes, recurringRes, debtsRes, receivablesRes, satPrefsRes] =
      await Promise.all([
        admin
          .from("finance_accounts")
          .select("*")
          .in("account_type", ["credit_card", "loan"])
          .eq("is_active", true),
        admin
          .from("finance_recurring_items")
          .select("*")
          .eq("status", "active"),
        admin
          .from("finance_debts")
          .select("*")
          .eq("status", "active")
          .not("due_date", "is", null),
        admin
          .from("finance_receivables")
          .select("*")
          .in("status", ["pending", "partial"])
          .not("expected_date", "is", null),
        admin
          .from("finance_preferences")
          .select(
            "user_id, base_currency, fx_rates, reminder_hour_local, sat_tax_enabled, sat_tax_regime, sat_tax_rate_pct, sat_reminder_days, recurrente_holding_account_id"
          )
          .eq("sat_tax_enabled", true),
      ]);

    const cards = (cardsRes.data ?? []) as unknown as FinanceAccount[];
    const recurringItems = (recurringRes.data ?? []) as unknown as FinanceRecurringItem[];
    const debts = (debtsRes.data ?? []) as unknown as FinanceDebt[];
    const receivables = (receivablesRes.data ?? []) as unknown as FinanceReceivable[];
    const satPrefsRows = (
      satPrefsRes.error ? [] : (satPrefsRes.data ?? [])
    ) as Array<Partial<FinancePreferences> & { user_id: string }>;
    const satPrefsByUser = new Map(satPrefsRows.map((p) => [String(p.user_id), p]));

    const candidateUserIds = [
      ...new Set([
        ...cards.map((c) => String(c.user_id)),
        ...recurringItems.map((r) => String(r.user_id)),
        ...debts.map((d) => String(d.user_id)),
        ...receivables.map((r) => String(r.user_id)),
        ...satPrefsRows.map((p) => String(p.user_id)),
      ]),
    ];
    const eligibleSet = await getEligibleFinanceCronUserIds(candidateUserIds);
    const userIds = candidateUserIds.filter((id) => eligibleSet.has(id));

    let saasRenewalAlertsSent = 0;
    let saasSlaAlertsSent = 0;

    // 5) SaaS trial & monthly renewal reminders (3 days before and day 0, Guatemala morning window)
    const gtClock = getLocalClock(now, "America/Guatemala");
    if (inWindow(gtClock.minutesOfDay, "09:00", 65)) {
      const [subsRes, staleProofsRes, ownerId] = await Promise.all([
        admin
          .from("finance_subscriptions")
          .select("*")
          .in("status", ["trialing", "active"])
          .limit(300),
        admin
          .from("finance_payment_proofs")
          .select("id, user_id, amount_gtq, reference_number, created_at")
          .eq("status", "pending")
          .lt("created_at", new Date(now.getTime() - 12 * 3_600_000).toISOString())
          .limit(50),
        resolveOwnerUserId(),
      ]);

      for (const raw of (subsRes.data ?? []) as Array<Record<string, unknown>>) {
        const sub = raw as unknown as FinanceSubscription;
        const evalRes = evaluateSubscriptionAccess(sub, now);
        if (
          !evalRes.hasAiAccess ||
          (evalRes.effectiveTier !== "trial" && evalRes.effectiveTier !== "paid") ||
          !evalRes.accessUntil
        ) {
          continue;
        }
        const accessUntilYmd = evalRes.accessUntil.slice(0, 10);
        const daysUntil = diffDaysYmd(gtClock.localDate, accessUntilYmd);

        // Preventive 3-day notice for active auto-renew card subscribers (reduces declines & disputes)
        if (sub.auto_renew && !sub.cancel_at_period_end) {
          if (evalRes.effectiveTier === "paid" && daysUntil === 3) {
            const title = `Tu Plan Fundador se renueva en 3 días (${accessUntilYmd})`;
            const body = `Se cobrará automáticamente Q${Number(sub.price_gtq || DEFAULT_FOUNDER_PRICE_GTQ).toFixed(0)} a tu tarjeta registrada.`;
            const claimed = await claimFinanceReminderSlot({
              userId: sub.user_id,
              targetKind: "saas_auto_renew_notice",
              targetId: sub.user_id,
              cycleKey: accessUntilYmd,
              daysBefore: 3,
              title,
              body,
              actionUrl: "/finanzas",
              executionId: metadata.executionId,
            });
            if (claimed) {
              await notifyCustomerAutoRenewUpcoming({
                userId: sub.user_id,
                customerEmail: sub.customer_email,
                customerName: sub.customer_name,
                renewDateYmd: accessUntilYmd,
                priceGtq: Number(sub.price_gtq || DEFAULT_FOUNDER_PRICE_GTQ),
                tagKey: `${sub.user_id}-${accessUntilYmd}`,
              });
              saasRenewalAlertsSent += 1;
            }
          }
          continue;
        }

        if (daysUntil !== 3 && daysUntil !== 0) continue;

        const title =
          daysUntil === 0
            ? evalRes.effectiveTier === "trial"
              ? "Hoy termina tu prueba gratis de Colibrí"
              : "Hoy vence tu mensualidad de Colibrí"
            : evalRes.effectiveTier === "trial"
              ? "Tu prueba gratis vence en 3 días"
              : "Tu Plan Fundador vence en 3 días";
        const body = `Renueva o activa por Q${Number(sub.price_gtq || DEFAULT_FOUNDER_PRICE_GTQ).toFixed(0)}/mes desde Mi Plan.`;

        const claimed = await claimFinanceReminderSlot({
          userId: sub.user_id,
          targetKind: "saas_renewal_reminder",
          targetId: sub.user_id,
          cycleKey: accessUntilYmd,
          daysBefore: daysUntil,
          title,
          body,
          actionUrl: "/finanzas",
          executionId: metadata.executionId,
        });

        if (claimed) {
          await notifyCustomerRenewalReminder({
            userId: sub.user_id,
            customerEmail: sub.customer_email,
            customerName: sub.customer_name,
            effectiveTier: evalRes.effectiveTier,
            daysRemaining: daysUntil,
            accessUntilYmd,
            priceGtq: Number(sub.price_gtq || DEFAULT_FOUNDER_PRICE_GTQ),
            tagKey: `${sub.user_id}-${accessUntilYmd}-${daysUntil}`,
          });
          saasRenewalAlertsSent += 1;
        }
      }

      // 6) Owner SLA alert if any transfer proof has been pending > 12h
      const staleProofs = (staleProofsRes.data ?? []) as Array<{
        id: string;
        amount_gtq: number;
        reference_number: string;
      }>;
      if (ownerId && staleProofs.length > 0) {
        const title =
          staleProofs.length === 1
            ? "1 boleta SaaS lleva +12h por confirmar"
            : `${staleProofs.length} boletas SaaS llevan +12h por confirmar`;
        const body =
          "Revisa las fotos de comprobantes en tu Consola de Suscriptores antes de que venza el pase provisional de 48h.";
        const claimed = await claimFinanceReminderSlot({
          userId: ownerId,
          targetKind: "saas_pending_proof_sla",
          targetId: ownerId,
          cycleKey: gtClock.localDate,
          daysBefore: 0,
          title,
          body,
          actionUrl: "/suscriptores",
          executionId: metadata.executionId,
        });
        if (claimed && isWebPushConfigured()) {
          await sendPushToUser(ownerId, {
            title,
            body,
            url: "/suscriptores",
            tag: `saas-sla-${gtClock.localDate}`,
            urgency: "high",
            actionLabel: "Revisar boletas",
          }).catch(() => undefined);
          saasSlaAlertsSent += 1;
        }
      }
    }

    if (userIds.length === 0) {
      metric("finance.reminders.swept", 0, { outcome: "empty" });
      if (saasRenewalAlertsSent > 0) {
        metric("finance.reminders.sent", saasRenewalAlertsSent, {
          kind: "saas_renewal_reminder",
        });
      }
      if (saasSlaAlertsSent > 0) {
        metric("finance.reminders.sent", saasSlaAlertsSent, {
          kind: "saas_pending_proof_sla",
        });
      }
      return;
    }

    const [pushPrefsRes, finPrefsRes] = await Promise.all([
      admin.from("push_preferences").select("user_id, timezone").in("user_id", userIds),
      admin
        .from("finance_preferences")
        .select(
          "user_id, reminder_hour_local, base_currency, fx_rates, weekly_digest_enabled, weekly_digest_day"
        )
        .in("user_id", userIds),
    ]);

    const tzByUser = new Map<string, string>();
    for (const row of pushPrefsRes.data ?? []) {
      if (row.user_id && row.timezone) {
        tzByUser.set(String(row.user_id), String(row.timezone));
      }
    }

    const finPrefsByUser = new Map<
      string,
      {
        reminderHour: string;
        baseCurrency: string;
        fxRates: Record<string, number>;
        weeklyDigestEnabled: boolean;
        weeklyDigestDay: 0 | 1;
      }
    >();
    for (const row of finPrefsRes.data ?? []) {
      if (!row.user_id) continue;
      const rawRates = (row.fx_rates ?? { USD: 7.75 }) as Record<string, unknown>;
      const fxRates: Record<string, number> = { USD: 7.75 };
      for (const [k, v] of Object.entries(rawRates)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) fxRates[k.trim().toUpperCase()] = n;
      }
      finPrefsByUser.set(String(row.user_id), {
        reminderHour: row.reminder_hour_local ? String(row.reminder_hour_local) : "08:30",
        baseCurrency: row.base_currency ? String(row.base_currency).toUpperCase() : "GTQ",
        fxRates,
        weeklyDigestEnabled: row.weekly_digest_enabled !== false,
        weeklyDigestDay: row.weekly_digest_day === 0 ? 0 : 1,
      });
    }

    const pushConfigured = isWebPushConfigured();

    // Group records by userId so we evaluate local clock once per user
    const cardsByUser = new Map<string, FinanceAccount[]>();
    for (const c of cards) {
      const uid = String(c.user_id);
      const list = cardsByUser.get(uid) ?? [];
      list.push({
        ...c,
        current_balance: Number(c.current_balance ?? 0),
        available_credit:
          c.available_credit !== null && c.available_credit !== undefined
            ? Number(c.available_credit)
            : null,
        secondary_currency: c.secondary_currency ? String(c.secondary_currency) : null,
        secondary_balance: Number(c.secondary_balance ?? 0),
        secondary_available_credit:
          c.secondary_available_credit !== null && c.secondary_available_credit !== undefined
            ? Number(c.secondary_available_credit)
            : null,
        secondary_statement_balance:
          c.secondary_statement_balance !== null && c.secondary_statement_balance !== undefined
            ? Number(c.secondary_statement_balance)
            : null,
        secondary_minimum_payment:
          c.secondary_minimum_payment !== null && c.secondary_minimum_payment !== undefined
            ? Number(c.secondary_minimum_payment)
            : null,
        credit_limit: c.credit_limit !== null ? Number(c.credit_limit) : null,
        statement_balance: c.statement_balance !== null ? Number(c.statement_balance) : null,
        minimum_payment: c.minimum_payment !== null ? Number(c.minimum_payment) : null,
        monthly_interest_rate_pct:
          c.monthly_interest_rate_pct !== null && c.monthly_interest_rate_pct !== undefined
            ? Number(c.monthly_interest_rate_pct)
            : null,
        cut_off_day: c.cut_off_day !== null ? Number(c.cut_off_day) : null,
        payment_due_day: c.payment_due_day !== null ? Number(c.payment_due_day) : null,
        last_paid_min_cycle_key: String(c.last_paid_min_cycle_key ?? ""),
        last_statement_captured_at: c.last_statement_captured_at
          ? String(c.last_statement_captured_at)
          : null,
        reminder_days_before: Array.isArray(c.reminder_days_before)
          ? c.reminder_days_before.map(Number)
          : [5, 2, 0],
      });
      cardsByUser.set(uid, list);
    }

    const recByUser = new Map<string, FinanceRecurringItem[]>();
    for (const r of recurringItems) {
      const uid = String(r.user_id);
      const list = recByUser.get(uid) ?? [];
      const amountMode = r.amount_mode === "variable" ? "variable" : "fixed";
      list.push({
        ...r,
        amount_mode: amountMode,
        amount:
          r.amount !== null && r.amount !== undefined && Number(r.amount) > 0
            ? Number(r.amount)
            : null,
        last_paid_amount:
          r.last_paid_amount !== null &&
          r.last_paid_amount !== undefined &&
          Number(r.last_paid_amount) > 0
            ? Number(r.last_paid_amount)
            : null,
        auto_log: amountMode === "variable" ? false : Boolean(r.auto_log),
        reminder_days_before: Array.isArray(r.reminder_days_before)
          ? r.reminder_days_before.map(Number)
          : [1, 0],
      });
      recByUser.set(uid, list);
    }

    const debtsByUser = new Map<string, FinanceDebt[]>();
    for (const d of debts) {
      const uid = String(d.user_id);
      const list = debtsByUser.get(uid) ?? [];
      list.push({
        ...d,
        original_amount: Number(d.original_amount ?? 0),
        remaining_balance: Number(d.remaining_balance ?? 0),
        monthly_payment: d.monthly_payment !== null ? Number(d.monthly_payment) : null,
        reminder_days_before: Array.isArray(d.reminder_days_before)
          ? d.reminder_days_before.map(Number)
          : [3, 0],
      });
      debtsByUser.set(uid, list);
    }

    const receivablesByUser = new Map<string, FinanceReceivable[]>();
    for (const r of receivables) {
      const uid = String(r.user_id);
      const list = receivablesByUser.get(uid) ?? [];
      list.push({
        ...r,
        original_amount: Number(r.original_amount ?? 0),
        received_amount: Number(r.received_amount ?? 0),
        remaining_amount: Number(r.remaining_amount ?? 0),
        reminder_days_before: Array.isArray(r.reminder_days_before)
          ? r.reminder_days_before.map(Number)
          : [2, 0],
      });
      receivablesByUser.set(uid, list);
    }

    for (const userId of userIds) {
      const tz = tzByUser.get(userId) ?? "America/Guatemala";
      const userFinPrefs = finPrefsByUser.get(userId) ?? {
        reminderHour: "08:30",
        baseCurrency: "GTQ",
        fxRates: { USD: 7.75 },
        weeklyDigestEnabled: true,
        weeklyDigestDay: 1 as const,
      };
      const clock = getLocalClock(now, tz);

      if (!inWindow(clock.minutesOfDay, userFinPrefs.reminderHour, 65)) {
        continue;
      }

      // 0) Start-of-week digest of scheduled recurring bills (Monday by default, or Sunday)
      if (userFinPrefs.weeklyDigestEnabled && clock.weekday === userFinPrefs.weeklyDigestDay) {
        const digest = buildWeeklyRecurringDigest({
          localDate: clock.localDate,
          recurringItems: recByUser.get(userId) ?? [],
          baseCurrency: userFinPrefs.baseCurrency,
          fxRates: userFinPrefs.fxRates,
        });
        if (digest) {
          const claimed = await claimFinanceReminderSlot({
            userId,
            targetKind: "weekly_recurring_digest",
            targetId: userId,
            cycleKey: clock.localDate,
            daysBefore: 7,
            title: digest.title,
            body: digest.body,
            actionUrl: digest.actionUrl,
            executionId: metadata.executionId,
          });
          if (claimed) {
            if (pushConfigured) {
              await sendPushToUser(userId, {
                title: digest.title,
                body: digest.body,
                url: digest.actionUrl,
                tag: `fin-weekly-${clock.localDate}`,
                urgency: "normal",
                actionLabel: "Ver cobros",
              }).catch(() => undefined);
            }
            weeklyDigestsSent += 1;
          }
        }
      }

      // 1) Credit cards & loans reminders
      for (const card of cardsByUser.get(userId) ?? []) {
        const cycle = computeCreditCardCycle(card, clock.localDate);
        if (!cycle) continue;
        const cardLabel = formatAccountDisplayName(card);

        // Payment due reminder (automatically silenced when paid for current cycle)
        if (
          !cycle.isPaidThisCycle &&
          cycle.daysUntilDue !== null &&
          cycle.cycleKey &&
          card.reminder_days_before.includes(cycle.daysUntilDue)
        ) {
          const days = cycle.daysUntilDue;
          const isMinPending = !cycle.isMinimumPaidThisCycle;
          const contadoParts = [formatMoney(cycle.amountDueEstimate, card.currency)];
          if (card.secondary_currency && cycle.secondaryAmountDueEstimate > 0) {
            contadoParts.push(
              formatMoney(cycle.secondaryAmountDueEstimate, card.secondary_currency)
            );
          }
          const minParts: string[] = [];
          if (cycle.minimumDueEstimate > 0) {
            minParts.push(formatMoney(cycle.minimumDueEstimate, card.currency));
          }
          if (card.secondary_currency && cycle.secondaryMinimumDueEstimate > 0) {
            minParts.push(
              formatMoney(cycle.secondaryMinimumDueEstimate, card.secondary_currency)
            );
          }
          const minText = minParts.length > 0 ? minParts.join(" + ") : null;

          const title = isMinPending
            ? days === 0
              ? `Hoy vence pago mínimo: ${cardLabel}`
              : days === 1
                ? `Mañana vence pago mínimo: ${cardLabel}`
                : `Confirma pago mínimo en ${days} días: ${cardLabel}`
            : days === 0
              ? `Hoy vence contado: ${cardLabel}`
              : days === 1
                ? `Mañana vence contado: ${cardLabel}`
                : `Pago contado en ${days} días: ${cardLabel}`;

          const body = isMinPending
            ? `${minText ? `Mínimo registrado: ${minText}` : `Contado: ${contadoParts.join(" + ")}`} (vence ${cycle.nextDueDate}).${cycle.needsFreshStatementCapture ? " Corte sin actualizar: verifica si cambió el mínimo o sube captura." : " Toca para confirmar tu pago mínimo y tipo de cambio en Colibrí."}`
            : `Mínimo cubierto · Resta Contado ${contadoParts.join(" + ")} (vence ${cycle.nextDueDate}). Toca para completar tu pago contado.`;

          const actionUrl = isMinPending
            ? `/colibri?confirmMinCard=${card.id}`
            : `/finanzas?tab=tarjetas&payCard=${card.id}&tier=full`;

          const claimed = await claimFinanceReminderSlot({
            userId,
            targetKind: "card_payment",
            targetId: card.id,
            cycleKey: cycle.cycleKey,
            daysBefore: days,
            title,
            body,
            actionUrl,
            executionId: metadata.executionId,
          });

          if (claimed) {
            if (pushConfigured) {
              await sendPushToUser(userId, {
                title,
                body,
                url: actionUrl,
                tag: `fin-card-${card.id}-${cycle.cycleKey}-${days}`,
                urgency: days <= 1 ? "high" : "normal",
                actionLabel: isMinPending ? "Confirmar mínimo" : "Pagar contado",
              }).catch(() => undefined);
            }
            cardAlertsSent += 1;
          }
        }

        // Cut-off day reminder (+1d follow-up if user hasn't uploaded fresh capture yet)
        const daysSinceLastCutOff = cycle.lastCutOffDate
          ? diffDaysYmd(cycle.lastCutOffDate, clock.localDate)
          : null;
        const isCutOffPromptDay =
          card.cut_off_reminder_enabled &&
          (cycle.daysUntilCutOff === 0 ||
            (daysSinceLastCutOff === 1 && cycle.needsFreshStatementCapture));

        if (isCutOffPromptDay && (cycle.nextCutOffDate || cycle.lastCutOffDate)) {
          const refCutDate =
            cycle.daysUntilCutOff === 0 ? cycle.nextCutOffDate! : cycle.lastCutOffDate!;
          const cutCycleKey = refCutDate.slice(0, 7);
          const daysTag = cycle.daysUntilCutOff === 0 ? 0 : 1;
          const title =
            cycle.daysUntilCutOff === 0
              ? `Hoy corta ${cardLabel} — Sube tu captura`
              : `Actualiza tu estado: ${cardLabel}`;
          const body = `Sube una captura del portal bancario para actualizar tu Pago Contado y Pago Mínimo de este ciclo (vence día ${card.payment_due_day ?? "—"}).`;
          const actionUrl = `/finanzas?tab=tarjetas&scanCard=${card.id}`;

          const claimed = await claimFinanceReminderSlot({
            userId,
            targetKind: "card_cutoff",
            targetId: card.id,
            cycleKey: cutCycleKey,
            daysBefore: daysTag,
            title,
            body,
            actionUrl,
            executionId: metadata.executionId,
          });

          if (claimed) {
            if (pushConfigured) {
              await sendPushToUser(userId, {
                title,
                body,
                url: actionUrl,
                tag: `fin-cutoff-${card.id}-${cutCycleKey}-${daysTag}`,
                urgency: "normal",
                actionLabel: "Subir captura",
              }).catch(() => undefined);
            }
            cutOffAlertsSent += 1;
          }
        }

        // Pre-cutoff overlimit alert (2 days and 1 day before cutoff) to prevent bank overlimit penalties
        const isPreCutoffOverlimitWindow =
          card.account_type === "credit_card" &&
          cycle.nextCutOffDate !== null &&
          (cycle.daysUntilCutOff === 2 || cycle.daysUntilCutOff === 1);
        const primaryOverlimit =
          typeof card.available_credit === "number" && card.available_credit < 0
            ? Math.abs(card.available_credit)
            : card.credit_limit !== null &&
                card.credit_limit > 0 &&
                card.current_balance > card.credit_limit
              ? Number((card.current_balance - card.credit_limit).toFixed(2))
              : 0;
        const secondaryOverlimit =
          card.secondary_currency &&
          typeof card.secondary_available_credit === "number" &&
          card.secondary_available_credit < 0
            ? Math.abs(card.secondary_available_credit)
            : 0;
        const isOverlimit =
          primaryOverlimit > 0 ||
          secondaryOverlimit > 0 ||
          (cycle.utilizationPct !== null && cycle.utilizationPct >= 100);

        if (isPreCutoffOverlimitWindow && isOverlimit && cycle.nextCutOffDate) {
          const daysToCut = cycle.daysUntilCutOff!;
          const cutCycleKey = cycle.nextCutOffDate.slice(0, 7);
          const overlimitParts: string[] = [];
          if (primaryOverlimit > 0) {
            overlimitParts.push(formatMoney(primaryOverlimit, card.currency));
          }
          if (secondaryOverlimit > 0 && card.secondary_currency) {
            overlimitParts.push(formatMoney(secondaryOverlimit, card.secondary_currency));
          }
          const title =
            daysToCut === 1
              ? `Mañana corta ${cardLabel} en sobregiro`
              : `En 2 días corta ${cardLabel} en sobregiro`;
          const body =
            overlimitParts.length > 0
              ? `Sobregiro estimado: ${overlimitParts.join(" + ")}. Abona antes del corte (${cycle.nextCutOffDate}) para evitar penalidad bancaria.`
              : `Uso al ${cycle.utilizationPct}% del límite. Abona antes del corte (${cycle.nextCutOffDate}) para evitar comisión por sobregiro.`;
          const actionUrl = `/finanzas?tab=tarjetas&card=${card.id}`;

          const claimed = await claimFinanceReminderSlot({
            userId,
            targetKind: "card_overlimit_pre_cutoff",
            targetId: card.id,
            cycleKey: cutCycleKey,
            daysBefore: daysToCut,
            title,
            body,
            actionUrl,
            executionId: metadata.executionId,
          });

          if (claimed) {
            if (pushConfigured) {
              await sendPushToUser(userId, {
                title,
                body,
                url: actionUrl,
                tag: `fin-overlimit-${card.id}-${cutCycleKey}-${daysToCut}`,
                urgency: "high",
                actionLabel: "Abonar antes de corte",
              }).catch(() => undefined);
            }
            overlimitAlertsSent += 1;
          }
        }
      }

      // 2) Subscriptions, fixed/variable bills, and installments
      for (const rec of recByUser.get(userId) ?? []) {
        const daysUntil = diffDaysYmd(clock.localDate, rec.next_due_date);
        const isVariable = rec.amount_mode === "variable";

        // Optional auto-log on due date (STRICTLY disabled for variable bills)
        if (
          !isVariable &&
          rec.auto_log &&
          rec.amount !== null &&
          rec.amount > 0 &&
          daysUntil <= 0 &&
          rec.last_paid_date !== rec.next_due_date
        ) {
          try {
            await markRecurringItemPaid({
              userId,
              recurringId: rec.id,
              paidDateYmd: clock.localDate,
              logTransaction: true,
              source: "RECURRING",
            });
            autoLoggedCount += 1;
          } catch (err) {
            console.warn("[finance-reminders] auto_log failed:", err);
          }
        }

        const isIncomeRec = rec.kind === "income";
        if (rec.reminder_days_before.includes(daysUntil)) {
          const title = isIncomeRec
            ? daysUntil === 0
              ? `Hoy toca cobrar: ${rec.name}`
              : daysUntil === 1
                ? `Mañana toca cobrar: ${rec.name}`
                : `En ${daysUntil} días cobras: ${rec.name}`
            : isVariable
              ? daysUntil === 0
                ? `Hoy toca pagar: ${rec.name}`
                : daysUntil === 1
                  ? `Mañana vence: ${rec.name}`
                  : `En ${daysUntil} días vence: ${rec.name}`
              : daysUntil === 0
                ? `Hoy se cobra: ${rec.name}`
                : daysUntil === 1
                  ? `Mañana se cobra: ${rec.name}`
                  : `En ${daysUntil} días: ${rec.name}`;

          const variableRef = rec.last_paid_amount
            ? ` (último: ${formatMoney(rec.last_paid_amount, rec.currency)})`
            : rec.amount
              ? ` (est. ~${formatMoney(rec.amount, rec.currency)})`
              : "";

          const body = isIncomeRec
            ? `Cobro recurrente: ${formatMoney(rec.amount ?? 0, rec.currency)} · Fecha ${rec.next_due_date} · Toca para registrar el ingreso.`
            : isVariable
              ? `Gasto variable${variableRef} · Fecha ${rec.next_due_date} · Toca para registrar cuánto gastaste este mes.`
              : `${formatMoney(rec.amount ?? 0, rec.currency)} · Fecha ${rec.next_due_date}${
                  rec.total_installments
                    ? ` · Cuota ${rec.paid_installments + 1}/${rec.total_installments}`
                    : ""
                }`;

          const actionUrl = isIncomeRec
            ? `/finanzas?tab=cobrar&payRecurring=${rec.id}`
            : `/finanzas?tab=suscripciones&payRecurring=${rec.id}`;

          const claimed = await claimFinanceReminderSlot({
            userId,
            targetKind: "recurring_due",
            targetId: rec.id,
            cycleKey: rec.next_due_date,
            daysBefore: daysUntil,
            title,
            body,
            actionUrl,
            executionId: metadata.executionId,
          });

          if (claimed) {
            if (pushConfigured) {
              await sendPushToUser(userId, {
                title,
                body,
                url: actionUrl,
                tag: `fin-rec-${rec.id}-${rec.next_due_date}-${daysUntil}`,
                urgency: daysUntil === 0 ? "high" : "normal",
                actionLabel: isIncomeRec
                  ? "Registrar cobro"
                  : isVariable
                    ? "Registrar monto"
                    : "Ver / Pagar",
              }).catch(() => undefined);
            }
            recurringAlertsSent += 1;
          }
        }
      }

      // 3) General debts with due_date
      for (const debt of debtsByUser.get(userId) ?? []) {
        if (!debt.due_date || debt.remaining_balance <= 0) continue;
        const daysUntil = diffDaysYmd(clock.localDate, debt.due_date);
        if (debt.reminder_days_before.includes(daysUntil)) {
          const title =
            daysUntil === 0
              ? `Hoy vence deuda: ${debt.creditor}`
              : daysUntil === 1
                ? `Mañana vence deuda: ${debt.creditor}`
                : `En ${daysUntil} días vence deuda: ${debt.creditor}`;
          const body = `${debt.title} · Saldo pendiente ${formatMoney(debt.remaining_balance, debt.currency)} (fecha ${debt.due_date}).`;
          const actionUrl = "/finanzas?tab=deudas";

          const claimed = await claimFinanceReminderSlot({
            userId,
            targetKind: "debt_due",
            targetId: debt.id,
            cycleKey: debt.due_date,
            daysBefore: daysUntil,
            title,
            body,
            actionUrl,
            executionId: metadata.executionId,
          });

          if (claimed) {
            if (pushConfigured) {
              await sendPushToUser(userId, {
                title,
                body,
                url: actionUrl,
                tag: `fin-debt-${debt.id}-${debt.due_date}-${daysUntil}`,
                urgency: daysUntil <= 1 ? "high" : "normal",
                actionLabel: "Ver deudas",
              }).catch(() => undefined);
            }
            debtAlertsSent += 1;
          }
        }
      }

      // 4) Accounts receivable follow-up reminders (2d before, due day, and +3d overdue)
      for (const rec of receivablesByUser.get(userId) ?? []) {
        if (!rec.expected_date || rec.remaining_amount <= 0) continue;
        const daysUntil = diffDaysYmd(clock.localDate, rec.expected_date);
        const shouldRemind =
          rec.reminder_days_before.includes(daysUntil) || daysUntil === -3;
        if (!shouldRemind) continue;

        const title =
          daysUntil < 0
            ? `Seguimiento de cobro atrasado: ${rec.client_name}`
            : daysUntil === 0
              ? `Hoy esperas cobro: ${rec.client_name}`
              : daysUntil === 1
                ? `Mañana esperas cobro: ${rec.client_name}`
                : `En ${daysUntil} días cobro: ${rec.client_name}`;
        const body = `${rec.project_title} · Pendiente ${formatMoney(rec.remaining_amount, rec.currency)} (esperado ${rec.expected_date}).`;
        const actionUrl = "/finanzas?tab=cobrar";

        const claimed = await claimFinanceReminderSlot({
          userId,
          targetKind: "receivable_due",
          targetId: rec.id,
          cycleKey: rec.expected_date,
          daysBefore: daysUntil,
          title,
          body,
          actionUrl,
          executionId: metadata.executionId,
        });

        if (claimed) {
          if (pushConfigured) {
            await sendPushToUser(userId, {
              title,
              body,
              url: actionUrl,
              tag: `fin-recbl-${rec.id}-${rec.expected_date}-${daysUntil}`,
              urgency: daysUntil <= 0 ? "high" : "normal",
              actionLabel: "Registrar cobro",
            }).catch(() => undefined);
          }
          receivableAlertsSent += 1;
        }
      }

      // 5) Guatemala SAT monthly tax declaration reminders (end-of-month + pending previous month)
      //    plus throttled owner alerts when paid charges are still missing a SAT FEL upload.
      const satPref = satPrefsByUser.get(userId);
      const satOwnerId = await resolveOwnerUserId();
      const isSatOwner = Boolean(satOwnerId && userId === satOwnerId);

      if (satPref && satPref.sat_tax_enabled) {
        const currentMonth = clock.localDate.slice(0, 7);
        const prevMonth = getPreviousPeriodMonth(currentMonth);
        const [declRes, txRes, accRes, curPendingFel, prevPendingFel] = await Promise.all([
          admin
            .from("finance_sat_declarations")
            .select("*")
            .eq("user_id", userId)
            .in("period_month", [currentMonth, prevMonth]),
          admin
            .from("finance_transactions")
            .select(
              "tx_date, tx_type, amount, currency, amount_in_base, is_invoiced, invoice_source"
            )
            .eq("user_id", userId)
            .eq("tx_type", "income")
            .gte("tx_date", `${prevMonth}-01`)
            .lte("tx_date", clock.localDate)
            .limit(500),
          admin
            .from("finance_accounts")
            .select("id, name, institution, account_type, currency, current_balance, is_active")
            .eq("user_id", userId)
            .eq("is_active", true),
          isSatOwner
            ? listPendingFelPaymentsForOwner(userId, currentMonth).catch(() => [])
            : Promise.resolve([]),
          isSatOwner
            ? listPendingFelPaymentsForOwner(userId, prevMonth).catch(() => [])
            : Promise.resolve([]),
        ]);

        const declMap = new Map(
          ((declRes.data ?? []) as unknown as FinanceSatDeclaration[]).map((d) => [
            d.period_month,
            d,
          ])
        );
        const baseCur = normalizeCurrencyCode(satPref.base_currency ?? "GTQ", "GTQ");
        const fxRates = (satPref.fx_rates ?? { USD: 7.75 }) as Record<string, number>;
        const ratePct = Number(satPref.sat_tax_rate_pct ?? 5);
        const incomeRows = ((txRes.data ?? []) as Array<Record<string, unknown>>).map(
          (row) => ({
            tx_date: String(row.tx_date ?? ""),
            tx_type: "income" as const,
            amount: Number(row.amount ?? 0),
            currency: normalizeCurrencyCode(String(row.currency ?? "GTQ"), "GTQ"),
            amount_in_base: Number(row.amount_in_base ?? 0),
            is_invoiced: Boolean(row.is_invoiced ?? false),
            invoice_source: String(row.invoice_source ?? "") as FinanceInvoiceSource,
          })
        ) as Array<
          Pick<
            FinanceTransaction,
            | "tx_type"
            | "tx_date"
            | "amount"
            | "currency"
            | "amount_in_base"
            | "is_invoiced"
            | "invoice_source"
          >
        >;

        const curSummary = computeSatMonthlySummary({
          periodMonth: currentMonth,
          transactions: incomeRows,
          taxRatePct: ratePct,
          baseCurrency: baseCur,
          fxRates,
          declaration: declMap.get(currentMonth) ?? null,
        });
        const prevSummary = computeSatMonthlySummary({
          periodMonth: prevMonth,
          transactions: incomeRows,
          taxRatePct: ratePct,
          baseCurrency: baseCur,
          fxRates,
          declaration: declMap.get(prevMonth) ?? null,
        });

        const triggers = evaluateSatReminderTriggersForDate({
          localDate: clock.localDate,
          configuredDays: Array.isArray(satPref.sat_reminder_days)
            ? satPref.sat_reminder_days
            : [31],
          currentMonthStatus: curSummary.status,
          previousMonthStatus: prevSummary.status,
          previousMonthHasInvoicedOrEnabled: true,
        });

        const recurrenteAcc = resolveRecurrenteHoldingAccount(
          (accRes.data ?? []) as unknown as FinanceAccount[],
          satPref.recurrente_holding_account_id ?? null
        );
        const recBalance = recurrenteAcc
          ? Math.max(0, Number(recurrenteAcc.current_balance ?? 0))
          : 0;
        const recHint =
          recBalance > 0
            ? ` · En Recurrente por retirar: ${formatMoney(recBalance, recurrenteAcc?.currency || "GTQ")}`
            : "";

        for (const trigger of triggers) {
          const targetSummary =
            trigger.kind === "previous_month_pending" ? prevSummary : curSummary;
          const periodLabel = formatPeriodMonthLabelEs(trigger.periodMonth);
          const title =
            trigger.kind === "previous_month_pending"
              ? `Pendiente declarar SAT · ${periodLabel}`
              : trigger.daysLeftInMonth === 0
                ? `Cierre de mes SAT · ${periodLabel}`
                : `Recordatorio SAT · ${periodLabel}`;

          const breakdownParts: string[] = [];
          if (targetSummary.invoicedDevelopmentsGtq > 0) {
            breakdownParts.push(
              `Desarrollos ${formatMoney(targetSummary.invoicedDevelopmentsGtq, "GTQ")}`
            );
          }
          if (targetSummary.invoicedSubscriptionsGtq > 0) {
            breakdownParts.push(
              `Suscripciones ${formatMoney(targetSummary.invoicedSubscriptionsGtq, "GTQ")}`
            );
          }
          if (targetSummary.invoicedOtherGtq > 0) {
            breakdownParts.push(
              `Otros ${formatMoney(targetSummary.invoicedOtherGtq, "GTQ")}`
            );
          }
          const pendingFelForPeriod =
            trigger.kind === "previous_month_pending"
              ? prevPendingFel.length
              : curPendingFel.length;
          const pendingFelHint =
            pendingFelForPeriod > 0
              ? ` · ${pendingFelForPeriod} cobro(s) sin FEL subida`
              : "";
          const lastDayHint =
            trigger.kind === "month_end_closing" && trigger.daysLeftInMonth === 0
              ? " Hoy es el último día del mes: declara al cierre del día para incluir todas tus FEL y evitar rectificar el formulario."
              : "";
          const body =
            targetSummary.totalInvoicedGtq > 0
              ? `Facturado: ${formatMoney(targetSummary.totalInvoicedGtq, "GTQ")} (${breakdownParts.join(" + ")}) → Impuesto est. (${ratePct}%): ${formatMoney(targetSummary.estimatedTaxGtq, "GTQ")}${pendingFelHint}${recHint}.${lastDayHint}`
              : `Sin facturas registradas en ${periodLabel}. Recuerda presentar declaración a cero en Declaraguate si corresponde${pendingFelHint}${recHint}.${lastDayHint}`;

          const actionUrl = "/finanzas?tab=resumen&sat=1";
          const claimed = await claimFinanceReminderSlot({
            userId,
            targetKind: "sat_tax_declaration",
            targetId: userId,
            cycleKey: trigger.periodMonth,
            daysBefore: trigger.triggerDay,
            title,
            body,
            actionUrl,
            executionId: metadata.executionId,
          });

          if (claimed) {
            if (pushConfigured) {
              await sendPushToUser(userId, {
                title,
                body,
                url: actionUrl,
                tag: `fin-sat-${trigger.periodMonth}-${trigger.triggerDay}`,
                urgency:
                  trigger.kind === "previous_month_pending" ||
                  trigger.daysLeftInMonth === 0
                    ? "high"
                    : "normal",
                actionLabel: "Revisar SAT",
              }).catch(() => undefined);
            }
            const ownerEmail = isSatOwner ? getConfiguredOwnerEmail() : null;
            if (ownerEmail && isSmtpConfigured()) {
              const baseUrl = resolveFinanceOrigin();
              const { html, text } = renderColibriTransactionalEmail({
                headline: title,
                bodyLines: [
                  body,
                  ...(pendingFelForPeriod > 0
                    ? [
                        `Tienes ${pendingFelForPeriod} pago(s) cobrados en ${periodLabel} pendientes de subir su factura SAT (FEL) en /suscriptores.`,
                      ]
                    : []),
                ],
                ctaLabel: "Revisar y declarar SAT",
                ctaUrl: `${baseUrl}${actionUrl}`,
              });
              await sendEmail({
                to: ownerEmail,
                subject: title,
                text,
                html,
              }).catch(() => undefined);
            }
            satTaxAlertsSent += 1;
          }
        }

        // Throttled owner reminder (max once every 2 days) when paid charges >24h old still miss a FEL upload
        if (isSatOwner) {
          const agedPendingFel = curPendingFel.filter(
            (item) => item.issue_date < clock.localDate
          );
          if (agedPendingFel.length > 0) {
            const dayNum = Number(clock.localDate.slice(8, 10)) || 1;
            const bucketSlot = Math.floor(dayNum / 2);
            const felTitle = `Facturas SAT pendientes de subir (${agedPendingFel.length})`;
            const felBody = `Tienes ${agedPendingFel.length} pago(s) confirmados sin factura FEL archivada. Súbelas en Suscriptores → Facturas SAT para enviarlas a tus clientes y tener listo tu mes fiscal.`;
            const claimedFel = await claimFinanceReminderSlot({
              userId,
              targetKind: "sat_pending_fel",
              targetId: userId,
              cycleKey: currentMonth,
              daysBefore: bucketSlot,
              title: felTitle,
              body: felBody,
              actionUrl: "/suscriptores",
              executionId: metadata.executionId,
            });
            if (claimedFel && pushConfigured) {
              await sendPushToUser(userId, {
                title: felTitle,
                body: felBody,
                url: "/suscriptores",
                tag: `fin-sat-fel-${currentMonth}-${bucketSlot}`,
                urgency: "normal",
                actionLabel: "Subir FEL",
              }).catch(() => undefined);
              satTaxAlertsSent += 1;
            }
          }
        }
      }
    }

    metric("finance.reminders.swept", userIds.length, { outcome: "success" });
    if (satTaxAlertsSent > 0) {
      metric("finance.reminders.sent", satTaxAlertsSent, {
        kind: "sat_tax_declaration",
      });
    }
    if (cardAlertsSent > 0) {
      metric("finance.reminders.sent", cardAlertsSent, { kind: "card_payment" });
    }
    if (cutOffAlertsSent > 0) {
      metric("finance.reminders.sent", cutOffAlertsSent, { kind: "card_cutoff" });
    }
    if (overlimitAlertsSent > 0) {
      metric("finance.reminders.sent", overlimitAlertsSent, {
        kind: "card_overlimit_pre_cutoff",
      });
    }
    if (recurringAlertsSent > 0) {
      metric("finance.reminders.sent", recurringAlertsSent, { kind: "recurring_due" });
    }
    if (weeklyDigestsSent > 0) {
      metric("finance.reminders.sent", weeklyDigestsSent, { kind: "weekly_recurring_digest" });
    }
    if (debtAlertsSent > 0) {
      metric("finance.reminders.sent", debtAlertsSent, { kind: "debt_due" });
    }
    if (receivableAlertsSent > 0) {
      metric("finance.reminders.sent", receivableAlertsSent, {
        kind: "receivable_due",
      });
    }
    if (autoLoggedCount > 0) {
      metric("finance.reminders.auto_logged", autoLoggedCount);
    }
    if (saasRenewalAlertsSent > 0) {
      metric("finance.reminders.sent", saasRenewalAlertsSent, {
        kind: "saas_renewal_reminder",
      });
    }
    if (saasSlaAlertsSent > 0) {
      metric("finance.reminders.sent", saasSlaAlertsSent, {
        kind: "saas_pending_proof_sla",
      });
    }
  } finally {
    metric(
      "finance.reminders.duration_ms",
      Math.round(performance.now() - startedAt)
    );
  }
});
