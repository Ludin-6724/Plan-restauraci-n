import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getFinanceOverview } from "@/features/finance/services/finance-repository";
import { localDateIsoFromUtc } from "@/features/ai-agent/utils/spanish-datetime-parser";
import type { HydratedFinanceAccountItem } from "@/features/ai-agent/types/bosque-operations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const querySchema = z.object({
  clientDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  clientTimezoneOffsetMin: z.coerce.number().int().min(-840).max(840).optional().default(360),
  cardId: z.string().uuid().optional(),
});

export async function GET(request: Request) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      outcome = "unauthorized";
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const parsed = querySchema.safeParse({
      clientDate: searchParams.get("clientDate") || undefined,
      clientTimezoneOffsetMin: searchParams.get("clientTimezoneOffsetMin") || undefined,
      cardId: searchParams.get("cardId") || undefined,
    });
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json({ error: "Parámetros inválidos." }, { status: 400 });
    }

    const today =
      parsed.data.clientDate ??
      localDateIsoFromUtc(new Date().toISOString(), parsed.data.clientTimezoneOffsetMin);

    const overview = await getFinanceOverview({ userId: user.id, today });
    const baseCurrency = overview.preferences.base_currency;
    const fxRates = overview.preferences.fx_rates;

    const cardMonthExpensesByAccountId = new Map<
      string,
      { primary: number; secondary: number }
    >();
    const accountById = new Map(overview.accounts.map((a) => [a.id, a]));
    for (const tx of overview.transactions) {
      if (tx.tx_type !== "expense" || !tx.account_id) continue;
      const acc = accountById.get(tx.account_id);
      if (!acc || acc.account_type !== "credit_card") continue;
      const curBucket = cardMonthExpensesByAccountId.get(acc.id) ?? {
        primary: 0,
        secondary: 0,
      };
      const txCur = tx.currency.trim().toUpperCase();
      const secCur = acc.secondary_currency?.trim().toUpperCase() ?? null;
      if (secCur && txCur === secCur && txCur !== acc.currency.trim().toUpperCase()) {
        curBucket.secondary = Math.round((curBucket.secondary + tx.amount) * 100) / 100;
      } else {
        curBucket.primary = Math.round((curBucket.primary + tx.amount) * 100) / 100;
      }
      cardMonthExpensesByAccountId.set(acc.id, curBucket);
    }

    const toHydrated = (
      a: (typeof overview.accounts)[number]
    ): HydratedFinanceAccountItem => ({
      id: a.id,
      name: a.name,
      accountType: a.account_type,
      institution: a.institution,
      last4: a.last4,
      currency: a.currency,
      currentBalance: a.current_balance,
      secondaryCurrency: a.secondary_currency ?? null,
      secondaryBalance: a.secondary_balance ?? 0,
      secondaryStatementBalance: a.secondary_statement_balance ?? null,
      secondaryMinimumPayment: a.secondary_minimum_payment ?? null,
      creditLimit: a.credit_limit,
      statementBalance: a.statement_balance,
      minimumPayment: a.minimum_payment,
      cutOffDay: a.cut_off_day,
      paymentDueDay: a.payment_due_day,
      nextDueDate: a.cycle?.nextDueDate ?? null,
      daysUntilDue: a.cycle?.daysUntilDue ?? null,
      isPaidThisCycle: a.cycle?.isPaidThisCycle ?? false,
      isMinimumPaidThisCycle: a.cycle?.isMinimumPaidThisCycle ?? false,
      needsFreshStatementCapture: a.cycle?.needsFreshStatementCapture ?? false,
      monthExpensesPrimary: cardMonthExpensesByAccountId.get(a.id)?.primary ?? 0,
      monthExpensesSecondary: cardMonthExpensesByAccountId.get(a.id)?.secondary ?? 0,
      reminderDaysBefore: a.reminder_days_before,
      lastStatementCapturedAt: a.last_statement_captured_at ?? null,
      isDefault: a.is_default,
    });

    const allHydrated = overview.accounts.filter((a) => a.is_active).map(toHydrated);
    const liquidAccounts = allHydrated.filter(
      (a) =>
        a.accountType === "cash" ||
        a.accountType === "checking" ||
        a.accountType === "savings"
    );

    const dueCards = allHydrated
      .filter((a) => {
        if (a.accountType !== "credit_card") return false;
        if (a.isPaidThisCycle || a.isMinimumPaidThisCycle) return false;
        if (a.daysUntilDue === null) return false;
        const maxReminderDays = Math.max(5, ...(a.reminderDaysBefore ?? [5, 2, 0]));
        const hasDebt = a.currentBalance > 0.01 || (a.secondaryBalance ?? 0) > 0.01;
        return hasDebt && a.daysUntilDue <= maxReminderDays;
      })
      .sort((a, b) => (a.daysUntilDue ?? 99) - (b.daysUntilDue ?? 99));

    const requestedCard = parsed.data.cardId
      ? allHydrated.find(
          (a) =>
            a.id === parsed.data.cardId &&
            (a.accountType === "credit_card" || a.accountType === "loan")
        ) ?? null
      : null;

    outcome = "success";
    metric("ai_agent.card_reminders.loaded", 1, {
      outcome: "success",
      has_due: String(dueCards.length > 0),
    });

    return NextResponse.json({
      today,
      baseCurrency,
      fxRates,
      dueCards,
      requestedCard,
      liquidAccounts,
    });
  } catch (err) {
    metric("ai_agent.card_reminders.loaded", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudieron consultar los recordatorios de tarjeta.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "ai_agent.card_reminders.duration_ms",
      Math.round(performance.now() - startedAt),
      { outcome }
    );
  }
}
