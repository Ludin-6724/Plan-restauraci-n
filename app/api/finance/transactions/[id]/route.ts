import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  FINANCE_INVOICE_SOURCES,
  FINANCE_TX_TYPES,
} from "@/features/finance/types";
import {
  deleteFinanceTransaction,
  updateFinanceTransaction,
} from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchTxSchema = z.object({
  tx_type: z.enum(FINANCE_TX_TYPES).optional(),
  amount: z.number().positive().optional(),
  currency: z.string().trim().min(1).max(8).optional(),
  tx_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  account_id: z.string().uuid().nullable().optional(),
  counterparty_account_id: z.string().uuid().nullable().optional(),
  investment_id: z.string().uuid().nullable().optional(),
  debt_id: z.string().uuid().nullable().optional(),
  category_slug: z.string().trim().max(60).nullable().optional(),
  merchant: z.string().max(140).optional(),
  description: z.string().max(500).optional(),
  tags: z.array(z.string().trim().max(32)).max(8).optional(),
  is_invoiced: z.boolean().optional(),
  invoice_source: z.enum(FINANCE_INVOICE_SOURCES).optional(),
  invoice_reference: z.string().max(240).optional(),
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
      return NextResponse.json({ error: "ID de movimiento inválido." }, { status: 400 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = patchTxSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Cambios inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const { transaction } = await updateFinanceTransaction(user.id, id, parsed.data);
    outcome = "success";
    metric("finance.transactions.mutated", 1, { action: "update", outcome: "success" });
    return NextResponse.json({ transaction });
  } catch (err) {
    metric("finance.transactions.mutated", 1, { action: "update", outcome: "error" });
    const msg = err instanceof Error ? err.message : "No se pudo actualizar el movimiento.";
    return NextResponse.json({ error: msg }, { status: msg.includes("No se encontró") ? 404 : 500 });
  } finally {
    metric(
      "finance.transactions.duration_ms",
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
      return NextResponse.json({ error: "ID de movimiento inválido." }, { status: 400 });
    }

    await deleteFinanceTransaction(user.id, id);
    outcome = "success";
    metric("finance.transactions.mutated", 1, { action: "delete", outcome: "success" });
    return NextResponse.json({ ok: true });
  } catch (err) {
    metric("finance.transactions.mutated", 1, { action: "delete", outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "No se pudo eliminar el movimiento.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.transactions.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "delete", outcome }
    );
  }
}
