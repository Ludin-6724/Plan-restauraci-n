import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { FINANCE_INVESTMENT_ASSET_TYPES } from "@/features/finance/types";
import {
  createFinanceTransaction,
  deleteFinanceInvestment,
  getFinanceInvestmentById,
  updateFinanceInvestment,
} from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchInvestmentSchema = z.object({
  action: z
    .enum(["update", "contribute", "withdraw", "record_yield", "record_loss", "record_expense"])
    .optional()
    .default("update"),
  name: z.string().trim().min(1).max(140).optional(),
  ticker: z.string().max(20).optional(),
  asset_type: z.enum(FINANCE_INVESTMENT_ASSET_TYPES).optional(),
  platform: z.string().max(80).optional(),
  currency: z.string().trim().min(1).max(8).optional(),
  account_id: z.string().uuid().nullable().optional(),
  quantity: z.number().nonnegative().optional(),
  avg_cost_unit: z.number().nonnegative().optional(),
  invested_capital: z.number().nonnegative().optional(),
  current_value: z.number().nonnegative().optional(),
  realized_gains: z.number().finite().optional(),
  dividends_received: z.number().nonnegative().optional(),
  operating_expenses: z.number().nonnegative().optional(),
  expected_monthly_yield: z.number().nonnegative().nullable().optional(),
  yield_payout_day: z.number().int().min(1).max(31).nullable().optional(),
  target_allocation_pct: z.number().min(0).max(100).nullable().optional(),
  notes: z.string().max(1000).optional(),
  is_active: z.boolean().optional(),
  // Optional fields for contribute/withdraw/record_yield
  amount: z.number().positive().optional(),
  source_account_id: z.string().uuid().nullable().optional(),
  is_dividend: z.boolean().optional().default(false),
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
      return NextResponse.json({ error: "ID de inversión inválido." }, { status: 400 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = patchInvestmentSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Cambios inválidos para la inversión.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const today = d.today ?? new Date().toISOString().slice(0, 10);

    if (d.action !== "update") {
      if (!d.amount || d.amount <= 0) {
        return NextResponse.json(
          { error: "Indica un monto mayor a cero." },
          { status: 400 }
        );
      }
      const existing = await getFinanceInvestmentById(user.id, id);
      if (!existing) {
        return NextResponse.json({ error: "No se encontró la inversión." }, { status: 404 });
      }
      const txType =
        d.action === "contribute"
          ? "investment_buy"
          : d.action === "withdraw"
            ? "investment_sell"
            : d.action === "record_loss"
              ? "investment_loss"
              : d.action === "record_expense"
                ? "investment_expense"
                : "investment_yield";
      const categorySlug =
        d.action === "contribute"
          ? "aporte_inversion"
          : d.action === "withdraw"
            ? "retiro_inversion"
            : d.action === "record_loss"
              ? "perdida_inversion"
              : d.action === "record_expense"
                ? "gasto_inversion"
                : d.is_dividend
                  ? "dividendos_intereses"
                  : "ganancia_inversion";

      const txRes = await createFinanceTransaction(user.id, {
        tx_type: txType,
        amount: d.amount,
        currency: d.currency ?? existing.currency,
        tx_date: today,
        account_id: d.action === "record_loss" ? null : (d.source_account_id ?? null),
        investment_id: existing.id,
        category_slug: categorySlug,
        merchant: existing.name,
        description:
          d.notes?.trim() ||
          `${
            d.action === "contribute"
              ? "Aporte a"
              : d.action === "withdraw"
                ? "Retiro de"
                : d.action === "record_loss"
                  ? "Pérdida en"
                  : d.action === "record_expense"
                    ? "Gasto operativo de"
                    : d.is_dividend
                      ? "Dividendo de"
                      : "Ganancia de"
          } ${existing.name}`,
        source: "MANUAL",
      });

      const refreshed = await getFinanceInvestmentById(user.id, id);
      outcome = "success";
      metric("finance.investments.mutated", 1, { action: d.action, outcome: "success" });
      return NextResponse.json({
        investment: refreshed,
        transaction: txRes.transaction,
      });
    }

    const {
      action: _a,
      amount: _am,
      source_account_id: _sa,
      is_dividend: _id,
      today: _t,
      ...patch
    } = d;
    void _a;
    void _am;
    void _sa;
    void _id;
    void _t;
    const { investment } = await updateFinanceInvestment(user.id, id, patch);
    outcome = "success";
    metric("finance.investments.mutated", 1, { action: "update", outcome: "success" });
    return NextResponse.json({ investment });
  } catch (err) {
    metric("finance.investments.mutated", 1, { action: "update", outcome: "error" });
    const msg = err instanceof Error ? err.message : "No se pudo actualizar la inversión.";
    return NextResponse.json({ error: msg }, { status: msg.includes("No se encontró") ? 404 : 500 });
  } finally {
    metric(
      "finance.investments.duration_ms",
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
      return NextResponse.json({ error: "ID de inversión inválido." }, { status: 400 });
    }

    await deleteFinanceInvestment(user.id, id);
    outcome = "success";
    metric("finance.investments.mutated", 1, { action: "delete", outcome: "success" });
    return NextResponse.json({ ok: true });
  } catch (err) {
    metric("finance.investments.mutated", 1, { action: "delete", outcome: "error" });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo eliminar la inversión." },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.investments.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "delete", outcome }
    );
  }
}
