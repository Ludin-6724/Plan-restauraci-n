import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { FINANCE_INVESTMENT_ASSET_TYPES } from "@/features/finance/types";
import {
  createFinanceInvestment,
  createFinanceTransaction,
  getFinanceInvestmentById,
  updateFinanceInvestment,
} from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createInvestmentSchema = z.object({
  name: z.string().trim().min(1).max(140),
  ticker: z.string().max(20).optional().default(""),
  asset_type: z.enum(FINANCE_INVESTMENT_ASSET_TYPES).optional().default("other"),
  platform: z.string().max(80).optional().default(""),
  currency: z.string().trim().min(1).max(8).optional(),
  account_id: z.string().uuid().nullable().optional(),
  source_account_id: z.string().uuid().nullable().optional(),
  quantity: z.number().nonnegative().optional().default(0),
  avg_cost_unit: z.number().nonnegative().optional().default(0),
  invested_capital: z.number().nonnegative().optional().default(0),
  current_value: z.number().nonnegative().optional(),
  realized_gains: z.number().finite().optional().default(0),
  dividends_received: z.number().nonnegative().optional().default(0),
  operating_expenses: z.number().nonnegative().optional().default(0),
  expected_monthly_yield: z.number().nonnegative().nullable().optional(),
  yield_payout_day: z.number().int().min(1).max(31).nullable().optional(),
  target_allocation_pct: z.number().min(0).max(100).nullable().optional(),
  notes: z.string().max(1000).optional().default(""),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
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
    const parsed = createInvestmentSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos de inversión inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const { source_account_id, today, ...invInput } = parsed.data;
    const fundingAccountId = source_account_id ?? null;
    const initialCapital = invInput.invested_capital ?? 0;

    let investment = await createFinanceInvestment(user.id, {
      ...invInput,
      account_id: invInput.account_id ?? fundingAccountId,
      ...(fundingAccountId && initialCapital > 0
        ? { invested_capital: 0, current_value: 0 }
        : {}),
    });

    if (fundingAccountId && initialCapital > 0) {
      await createFinanceTransaction(user.id, {
        tx_type: "investment_buy",
        amount: initialCapital,
        currency: investment.currency,
        tx_date: today ?? new Date().toISOString().slice(0, 10),
        account_id: fundingAccountId,
        investment_id: investment.id,
        category_slug: "aporte_inversion",
        merchant: investment.name,
        description: `Capital inicial en ${investment.name}`,
        source: "MANUAL",
      });
      if (
        invInput.current_value !== undefined &&
        invInput.current_value !== initialCapital
      ) {
        const updated = await updateFinanceInvestment(user.id, investment.id, {
          current_value: invInput.current_value,
        });
        investment = updated.investment;
      } else {
        investment = (await getFinanceInvestmentById(user.id, investment.id)) ?? investment;
      }
    }

    outcome = "success";
    metric("finance.investments.mutated", 1, { action: "create", outcome: "success" });
    return NextResponse.json({ investment }, { status: 201 });
  } catch (err) {
    metric("finance.investments.mutated", 1, { action: "create", outcome: "error" });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo crear la inversión." },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.investments.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "create", outcome }
    );
  }
}
