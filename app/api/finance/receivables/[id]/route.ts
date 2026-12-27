import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  FINANCE_INVOICE_SOURCES,
  FINANCE_RECEIVABLE_CATEGORIES,
  FINANCE_RECEIVABLE_STATUSES,
} from "@/features/finance/types";
import {
  deleteFinanceReceivable,
  recordFinanceReceivableCollection,
  updateFinanceReceivable,
} from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchReceivableSchema = z.object({
  action: z.enum(["update", "collect"]).optional().default("update"),
  client_name: z.string().trim().min(1).max(120).optional(),
  project_title: z.string().trim().min(1).max(160).optional(),
  category: z.enum(FINANCE_RECEIVABLE_CATEGORIES).optional(),
  currency: z.string().trim().min(1).max(8).optional(),
  original_amount: z.number().positive().optional(),
  received_amount: z.number().nonnegative().optional(),
  remaining_amount: z.number().nonnegative().optional(),
  expected_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  reminder_days_before: z.array(z.number().int().min(0).max(30)).max(6).optional(),
  status: z.enum(FINANCE_RECEIVABLE_STATUSES).optional(),
  notes: z.string().max(1000).optional(),
  is_invoiced: z.boolean().optional(),
  invoice_source: z.enum(FINANCE_INVOICE_SOURCES).optional(),
  invoice_reference: z.string().max(240).optional(),
  // Optional fields for `action: "collect"`
  collected_amount: z.number().positive().optional(),
  to_account_id: z.string().uuid().nullable().optional(),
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
      return NextResponse.json(
        { error: "ID de cuenta por cobrar inválido." },
        { status: 400 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = patchReceivableSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Cambios inválidos para la cuenta por cobrar.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    actionTag = d.action;

    if (d.action === "collect") {
      const txDate = d.tx_date ?? d.today ?? new Date().toISOString().slice(0, 10);
      const res = await recordFinanceReceivableCollection(user.id, id, {
        amount: d.collected_amount,
        currency: d.currency,
        tx_date: txDate,
        to_account_id: d.to_account_id ?? null,
        notes: d.notes,
        is_invoiced: d.is_invoiced,
        invoice_source: d.invoice_source,
        invoice_reference: d.invoice_reference,
        source: "MANUAL",
      });
      outcome = "success";
      metric("finance.receivables.mutated", 1, { action: "collect", outcome: "success" });
      return NextResponse.json({
        receivable: res.receivable,
        transaction: res.transaction,
      });
    }

    const {
      action: _a,
      collected_amount: _c,
      to_account_id: _to,
      tx_date: _d,
      today: _t,
      invoice_reference: _ir,
      ...patch
    } = d;
    void _a;
    void _c;
    void _to;
    void _d;
    void _t;
    void _ir;

    const { receivable } = await updateFinanceReceivable(user.id, id, patch);
    outcome = "success";
    metric("finance.receivables.mutated", 1, { action: "update", outcome: "success" });
    return NextResponse.json({ receivable });
  } catch (err) {
    metric("finance.receivables.mutated", 1, { action: actionTag, outcome: "error" });
    const msg =
      err instanceof Error ? err.message : "No se pudo actualizar la cuenta por cobrar.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("No se encontró") ? 404 : 500 }
    );
  } finally {
    metric(
      "finance.receivables.duration_ms",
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
      return NextResponse.json(
        { error: "ID de cuenta por cobrar inválido." },
        { status: 400 }
      );
    }

    await deleteFinanceReceivable(user.id, id);
    outcome = "success";
    metric("finance.receivables.mutated", 1, { action: "delete", outcome: "success" });
    return NextResponse.json({ ok: true });
  } catch (err) {
    metric("finance.receivables.mutated", 1, { action: "delete", outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "No se pudo eliminar la cuenta por cobrar.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.receivables.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "delete", outcome }
    );
  }
}
