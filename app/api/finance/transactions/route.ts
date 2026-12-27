import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  FINANCE_INVOICE_SOURCES,
  FINANCE_TX_TYPES,
} from "@/features/finance/types";
import { createFinanceTransaction } from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createTxSchema = z.object({
  tx_type: z.enum(FINANCE_TX_TYPES),
  amount: z.number().positive(),
  currency: z.string().trim().min(1).max(8).optional(),
  tx_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  account_id: z.string().uuid().nullable().optional(),
  counterparty_account_id: z.string().uuid().nullable().optional(),
  investment_id: z.string().uuid().nullable().optional(),
  recurring_item_id: z.string().uuid().nullable().optional(),
  debt_id: z.string().uuid().nullable().optional(),
  category_slug: z.string().trim().max(60).nullable().optional(),
  merchant: z.string().max(140).optional().default(""),
  description: z.string().max(500).optional().default(""),
  tags: z.array(z.string().trim().max(32)).max(8).optional().default([]),
  is_invoiced: z.boolean().optional().default(false),
  invoice_source: z.enum(FINANCE_INVOICE_SOURCES).optional().default(""),
  invoice_reference: z.string().max(240).optional().default(""),
});

export async function POST(request: Request) {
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

    const rawBody = await request.json().catch(() => null);
    const parsed = createTxSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos del movimiento inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await createFinanceTransaction(user.id, {
      ...parsed.data,
      source: "MANUAL",
    });

    outcome = "success";
    metric("finance.transactions.mutated", 1, {
      action: "create",
      tx_type: parsed.data.tx_type,
      outcome: "success",
    });
    return NextResponse.json({ transaction: result.transaction }, { status: 201 });
  } catch (err) {
    metric("finance.transactions.mutated", 1, { action: "create", outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "No se pudo guardar el movimiento.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.transactions.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "create", outcome }
    );
  }
}
