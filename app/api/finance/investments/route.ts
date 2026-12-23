import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { FINANCE_INVESTMENT_ASSET_TYPES } from "@/features/finance/types";
import { createFinanceInvestment } from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createInvestmentSchema = z.object({
  name: z.string().trim().min(1).max(140),
  ticker: z.string().max(20).optional().default(""),
  asset_type: z.enum(FINANCE_INVESTMENT_ASSET_TYPES).optional().default("other"),
  platform: z.string().max(80).optional().default(""),
  currency: z.string().trim().min(1).max(8).optional().default("USD"),
  account_id: z.string().uuid().nullable().optional(),
  quantity: z.number().nonnegative().optional().default(0),
  avg_cost_unit: z.number().nonnegative().optional().default(0),
  invested_capital: z.number().nonnegative().optional().default(0),
  current_value: z.number().nonnegative().optional(),
  realized_gains: z.number().finite().optional().default(0),
  dividends_received: z.number().nonnegative().optional().default(0),
  target_allocation_pct: z.number().min(0).max(100).nullable().optional(),
  notes: z.string().max(1000).optional().default(""),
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

    const investment = await createFinanceInvestment(user.id, parsed.data);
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
