import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { FINANCE_ACCOUNT_TYPES } from "@/features/finance/types";
import { ACCOUNT_COLOR_KEYS } from "@/features/finance/utils/account-colors";
import {
  deleteFinanceAccount,
  recordCreditCardCyclePayment,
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
  available_credit: z.number().finite().nullable().optional(),
  secondary_currency: z.string().trim().min(1).max(8).nullable().optional(),
  secondary_balance: z.number().finite().optional(),
  secondary_available_credit: z.number().finite().nullable().optional(),
  secondary_statement_balance: z.number().nonnegative().nullable().optional(),
  secondary_minimum_payment: z.number().nonnegative().nullable().optional(),
  credit_limit: z.number().nonnegative().nullable().optional(),
  statement_balance: z.number().nonnegative().nullable().optional(),
  minimum_payment: z.number().nonnegative().nullable().optional(),
  monthly_interest_rate_pct: z.number().min(0).max(25).nullable().optional(),
  cut_off_day: z.number().int().min(1).max(31).nullable().optional(),
  payment_due_day: z.number().int().min(1).max(31).nullable().optional(),
  reminder_days_before: z.array(z.number().int().min(0).max(30)).max(6).optional(),
  cut_off_reminder_enabled: z.boolean().optional(),
  last_paid_cycle_key: z.string().max(16).optional(),
  last_paid_min_cycle_key: z.string().max(16).optional(),
  last_statement_captured_at: z.string().nullable().optional(),
  notes: z.string().max(1000).optional(),
  is_default: z.boolean().optional(),
  is_favorite: z.boolean().optional(),
  sort_order: z.number().int().min(0).max(10000).optional(),
  color_key: z.enum(["", ...ACCOUNT_COLOR_KEYS]).optional(),
  is_active: z.boolean().optional(),
  // Optional fields for `action: "mark_paid"`
  payment_tier: z.enum(["full", "minimum", "custom"]).optional().default("full"),
  paid_amount: z.number().nonnegative().optional(),
  secondary_paid_amount: z.number().nonnegative().optional(),
  fx_rate_override: z.number().positive().max(1000).nullable().optional(),
  secondary_source_amount: z.number().positive().nullable().optional(),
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
      const paid = await recordCreditCardCyclePayment(user.id, id, {
        payment_tier: d.payment_tier,
        paid_amount: d.paid_amount,
        secondary_paid_amount: d.secondary_paid_amount,
        fx_rate_override: d.fx_rate_override ?? null,
        secondary_source_amount: d.secondary_source_amount ?? null,
        from_account_id: d.from_account_id ?? null,
        today,
        source: "MANUAL",
      });
      outcome = "success";
      metric("finance.accounts.mutated", 1, {
        action: `mark_paid_${d.payment_tier}`,
        outcome: "success",
      });
      return NextResponse.json({
        account: paid.account,
        createdTxIds: paid.createdTxIds,
      });
    }

    const {
      action: _a,
      payment_tier: _pt,
      paid_amount: _p,
      secondary_paid_amount: _sp,
      fx_rate_override: _fx,
      secondary_source_amount: _ssa,
      from_account_id: _f,
      today: _t,
      ...patch
    } = d;
    void _a;
    void _pt;
    void _p;
    void _sp;
    void _fx;
    void _ssa;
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
