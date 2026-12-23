import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  FINANCE_RECURRING_FREQUENCIES,
  FINANCE_RECURRING_KINDS,
  FINANCE_RECURRING_STATUSES,
} from "@/features/finance/types";
import {
  deleteFinanceRecurringItem,
  markRecurringItemPaid,
  updateFinanceRecurringItem,
} from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchRecurringSchema = z.object({
  action: z.enum(["update", "mark_paid"]).optional().default("update"),
  kind: z.enum(FINANCE_RECURRING_KINDS).optional(),
  name: z.string().trim().min(1).max(140).optional(),
  amount: z.number().positive().optional(),
  currency: z.string().trim().min(1).max(8).optional(),
  category_slug: z.string().trim().max(60).optional(),
  account_id: z.string().uuid().nullable().optional(),
  frequency: z.enum(FINANCE_RECURRING_FREQUENCIES).optional(),
  billing_day: z.number().int().min(1).max(31).nullable().optional(),
  next_due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reminder_days_before: z.array(z.number().int().min(0).max(30)).max(6).optional(),
  auto_log: z.boolean().optional(),
  total_installments: z.number().int().min(1).max(360).nullable().optional(),
  paid_installments: z.number().int().min(0).max(360).optional(),
  notes: z.string().max(1000).optional(),
  status: z.enum(FINANCE_RECURRING_STATUSES).optional(),
  log_transaction: z.boolean().optional().default(true),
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
      return NextResponse.json({ error: "ID de compromiso inválido." }, { status: 400 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = patchRecurringSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Cambios inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const today = d.today ?? new Date().toISOString().slice(0, 10);

    if (d.action === "mark_paid") {
      const res = await markRecurringItemPaid({
        userId: user.id,
        recurringId: id,
        paidDateYmd: today,
        logTransaction: d.log_transaction,
        source: "MANUAL",
      });
      outcome = "success";
      metric("finance.recurring.mutated", 1, { action: "mark_paid", outcome: "success" });
      return NextResponse.json({
        item: res.item,
        transaction: res.createdTx?.transaction ?? null,
      });
    }

    const { action: _a, log_transaction: _l, today: _t, ...patch } = d;
    void _a;
    void _l;
    void _t;
    const { item } = await updateFinanceRecurringItem(user.id, id, patch);
    outcome = "success";
    metric("finance.recurring.mutated", 1, { action: "update", outcome: "success" });
    return NextResponse.json({ item });
  } catch (err) {
    metric("finance.recurring.mutated", 1, { action: "update", outcome: "error" });
    const msg = err instanceof Error ? err.message : "No se pudo actualizar el compromiso.";
    return NextResponse.json({ error: msg }, { status: msg.includes("No se encontró") ? 404 : 500 });
  } finally {
    metric(
      "finance.recurring.duration_ms",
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
      return NextResponse.json({ error: "ID de compromiso inválido." }, { status: 400 });
    }

    await deleteFinanceRecurringItem(user.id, id);
    outcome = "success";
    metric("finance.recurring.mutated", 1, { action: "delete", outcome: "success" });
    return NextResponse.json({ ok: true });
  } catch (err) {
    metric("finance.recurring.mutated", 1, { action: "delete", outcome: "error" });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo eliminar el compromiso." },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.recurring.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "delete", outcome }
    );
  }
}
