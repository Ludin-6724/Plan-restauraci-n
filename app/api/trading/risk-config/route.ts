import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  getOrInitRiskConfig,
  updateRiskConfig,
} from "@/features/options-trading/services/trading-repository";
import { getCircuitBreakerStatus } from "@/features/options-trading/services/circuit-breaker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UpdateRiskConfigSchema = z.object({
  account_equity_usd: z.number().nonnegative().max(100_000_000).optional(),
  max_risk_per_trade_usd: z.number().positive().max(1_000_000).optional(),
  max_daily_loss_usd: z.number().nonnegative().max(1_000_000).optional(),
  max_weekly_loss_usd: z.number().nonnegative().max(5_000_000).optional(),
  max_losing_trades_per_day: z.number().int().min(1).max(10).optional(),
  cool_off_hours: z.number().int().min(1).max(168).optional(),
  sizing_mode: z.enum(["stop_estimated", "full_premium"]).optional(),
  max_contracts_hard_limit: z.number().int().min(1).max(500).optional(),
  panic_lock_enabled: z.boolean().optional(),
  rules_notes: z.string().max(2000).optional(),
});

export async function GET() {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const config = await getOrInitRiskConfig(user.id);
    const circuitBreaker = await getCircuitBreakerStatus(user.id, { config });
    return NextResponse.json({ config, circuitBreaker });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error cargando configuración de riesgo.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => ({}));
    const parsed = UpdateRiskConfigSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Parámetros de riesgo inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const config = await updateRiskConfig(user.id, parsed.data);
    const circuitBreaker = await getCircuitBreakerStatus(user.id, { config });
    return NextResponse.json({ ok: true, config, circuitBreaker });
  } catch (err) {
    const message = err instanceof Error ? err.message : "No se pudo guardar configuración.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
