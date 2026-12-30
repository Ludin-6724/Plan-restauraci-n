import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { reconcileFinanceAccountBalance } from "@/features/finance/services/finance-repository";
import { ACCOUNT_RECONCILE_REASONS } from "@/features/finance/utils/reconcile-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const reconcileBodySchema = z.object({
  counted_balance: z.number().finite(),
  tx_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  reason_code: z.enum(ACCOUNT_RECONCILE_REASONS).optional(),
  counterparty_account_id: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(300).optional(),
});

export async function POST(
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
    const parsed = reconcileBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos de ajuste de saldo inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const txDate = parsed.data.tx_date ?? new Date().toISOString().slice(0, 10);
    const result = await reconcileFinanceAccountBalance(user.id, id, {
      counted_balance: parsed.data.counted_balance,
      tx_date: txDate,
      reason_code: parsed.data.reason_code,
      counterparty_account_id: parsed.data.counterparty_account_id ?? null,
      notes: parsed.data.notes,
      source: "MANUAL",
    });

    outcome = "success";
    metric("finance.account.reconciled", 1, {
      outcome: "success",
      reason: result.reason_code,
      direction:
        result.delta < 0 ? "shortfall" : result.delta > 0 ? "surplus" : "exact",
    });

    return NextResponse.json({
      account: result.account,
      delta: result.delta,
      reason_code: result.reason_code,
      transaction: result.transaction,
    });
  } catch (err) {
    metric("finance.account.reconciled", 1, { outcome: "error" });
    const msg =
      err instanceof Error
        ? err.message
        : "No se pudo completar el ajuste de saldo.";
    const status =
      msg.includes("contraparte") || msg.includes("transferencia") ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  } finally {
    metric(
      "finance.account.reconcile_duration_ms",
      Math.round(performance.now() - startedAt),
      { outcome }
    );
  }
}
