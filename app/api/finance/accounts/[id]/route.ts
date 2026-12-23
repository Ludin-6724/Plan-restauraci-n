import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { FINANCE_ACCOUNT_TYPES } from "@/features/finance/types";
import { computeCreditCardCycle } from "@/features/finance/engine/billing-cycle";
import {
  createFinanceTransaction,
  deleteFinanceAccount,
  getFinanceAccountById,
  updateFinanceAccount,
} from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchAccountSchema = z.object({
  action: z.enum(["update", "mark_paid"]).optional().default("update"),
  name: z.string().trim().min(1).max(120).optional(),
  account_type: z.enum(FINANCE_ACCOUNT_TYPES).optional(),
  institution: z.string().max(100).optional(),
  last4: z.string().max(10).optional(),
  currency: z.string().trim().min(1).max(8).optional(),
  current_balance: z.number().finite().optional(),
  credit_limit: z.number().nonnegative().nullable().optional(),
  statement_balance: z.number().nonnegative().nullable().optional(),
  minimum_payment: z.number().nonnegative().nullable().optional(),
  cut_off_day: z.number().int().min(1).max(31).nullable().optional(),
  payment_due_day: z.number().int().min(1).max(31).nullable().optional(),
  reminder_days_before: z.array(z.number().int().min(0).max(30)).max(6).optional(),
  cut_off_reminder_enabled: z.boolean().optional(),
  last_paid_cycle_key: z.string().max(16).optional(),
  notes: z.string().max(1000).optional(),
  is_default: z.boolean().optional(),
  is_active: z.boolean().optional(),
  // Optional fields for `action: "mark_paid"`
  paid_amount: z.number().positive().optional(),
  from_account_id: z.string().uuid().nullable().optional(),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      outcome = "bad_request";
      return NextResponse.json({ error: "ID de cuenta inválido." }, { status: 400 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = patchAccountSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Cambios inválidos para la cuenta.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const today = d.today ?? new Date().toISOString().slice(0, 10);

    if (d.action === "mark_paid") {
      const card = await getFinanceAccountById(user.id, id);
      if (!card) {
        return NextResponse.json({ error: "No se encontró la tarjeta." }, { status: 404 });
      }
      const cycle = computeCreditCardCycle(card, today);
      const amountToPay = d.paid_amount ?? cycle?.amountDueEstimate ?? card.current_balance;

      if (amountToPay > 0) {
        await createFinanceTransaction(user.id, {
          tx_type: "card_payment",
          amount: amountToPay,
          currency: card.currency,
          tx_date: today,
          account_id: d.from_account_id ?? null,
          counterparty_account_id: card.id,
          category_slug: "pago_tarjeta",
          merchant: card.name,
          description: `Pago tarjeta ${card.name}${card.last4 ? ` ••••${card.last4}` : ""}`,
          source: "MANUAL",
        });
      }

      const refreshed = await updateFinanceAccount(
        user.id,
        id,
        {
          last_paid_cycle_key: cycle?.cycleKey ?? today.slice(0, 7),
        },
        today
      );
      outcome = "success";
      metric("finance.accounts.mutated", 1, { action: "mark_paid", outcome: "success" });
      return NextResponse.json({ account: refreshed.account });
    }

    const { action: _a, paid_amount: _p, from_account_id: _f, today: _t, ...patch } = d;
    void _a;
    void _p;
    void _f;
    void _t;
    const { account } = await updateFinanceAccount(user.id, id, patch, today);
    outcome = "success";
    metric("finance.accounts.mutated", 1, { action: "update", outcome: "success" });
    return NextResponse.json({ account });
  } catch (err) {
    metric("finance.accounts.mutated", 1, { action: "update", outcome: "error" });
    const msg = err instanceof Error ? err.message : "No se pudo actualizar la cuenta.";
    return NextResponse.json({ error: msg }, { status: msg.includes("No se encontró") ? 404 : 500 });
  } finally {
    metric(
      "finance.accounts.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "update", outcome }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      outcome = "bad_request";
      return NextResponse.json({ error: "ID de cuenta inválido." }, { status: 400 });
    }

    await deleteFinanceAccount(user.id, id);
    outcome = "success";
    metric("finance.accounts.mutated", 1, { action: "delete", outcome: "success" });
    return NextResponse.json({ ok: true });
  } catch (err) {
    metric("finance.accounts.mutated", 1, { action: "delete", outcome: "error" });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo eliminar la cuenta." },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.accounts.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "delete", outcome }
    );
  }
}
