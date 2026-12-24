import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  FINANCE_DEBT_CATEGORIES,
  FINANCE_DEBT_STATUSES,
} from "@/features/finance/types";
import {
  deleteFinanceDebt,
  recordFinanceDebtPayment,
  updateFinanceDebt,
} from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchDebtSchema = z.object({
  action: z.enum(["update", "record_payment"]).optional().default("update"),
  creditor: z.string().trim().min(1).max(120).optional(),
  title: z.string().trim().min(1).max(140).optional(),
  category: z.enum(FINANCE_DEBT_CATEGORIES).optional(),
  currency: z.string().trim().min(1).max(8).optional(),
  original_amount: z.number().positive().optional(),
  remaining_balance: z.number().nonnegative().optional(),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  monthly_payment: z.number().positive().nullable().optional(),
  reminder_days_before: z.array(z.number().int().min(0).max(30)).max(6).optional(),
  status: z.enum(FINANCE_DEBT_STATUSES).optional(),
  notes: z.string().max(1000).optional(),
  // Optional fields for `action: "record_payment"`
  paid_amount: z.number().positive().optional(),
  from_account_id: z.string().uuid().nullable().optional(),
  tx_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = performance.now();
  let outcome = "error";
  let actionTag = "update";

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
      return NextResponse.json({ error: "ID de deuda inválido." }, { status: 400 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = patchDebtSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Cambios inválidos para la deuda.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    actionTag = d.action;

    if (d.action === "record_payment") {
      const txDate = d.tx_date ?? d.today ?? new Date().toISOString().slice(0, 10);
      const res = await recordFinanceDebtPayment(user.id, id, {
        amount: d.paid_amount,
        currency: d.currency,
        tx_date: txDate,
        from_account_id: d.from_account_id ?? null,
        notes: d.notes,
        source: "MANUAL",
      });
      outcome = "success";
      metric("finance.debts.mutated", 1, { action: "record_payment", outcome: "success" });
      return NextResponse.json({ debt: res.debt, transaction: res.transaction });
    }

    const {
      action: _a,
      paid_amount: _p,
      from_account_id: _f,
      tx_date: _d,
      today: _t,
      ...patch
    } = d;
    void _a;
    void _p;
    void _f;
    void _d;
    void _t;

    const { debt } = await updateFinanceDebt(user.id, id, patch);
    outcome = "success";
    metric("finance.debts.mutated", 1, { action: "update", outcome: "success" });
    return NextResponse.json({ debt });
  } catch (err) {
    metric("finance.debts.mutated", 1, { action: actionTag, outcome: "error" });
    const msg = err instanceof Error ? err.message : "No se pudo actualizar la deuda.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("No se encontró") ? 404 : 500 }
    );
  } finally {
    metric(
      "finance.debts.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: actionTag, outcome }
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
      return NextResponse.json({ error: "ID de deuda inválido." }, { status: 400 });
    }

    await deleteFinanceDebt(user.id, id);
    outcome = "success";
    metric("finance.debts.mutated", 1, { action: "delete", outcome: "success" });
    return NextResponse.json({ ok: true });
  } catch (err) {
    metric("finance.debts.mutated", 1, { action: "delete", outcome: "error" });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo eliminar la deuda." },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.debts.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "delete", outcome }
    );
  }
}
