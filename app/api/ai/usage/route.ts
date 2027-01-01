import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { canViewAiUsagePanel } from "@/features/ai-agent/utils/usage-access";
import {
  getAiUsageDashboardData,
  recordAiStudioTopup,
  syncAiStudioBalance,
  updateAiUsageSettings,
} from "@/features/ai-agent/services/usage-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const updateSettingsSchema = z.object({
  mode: z.literal("settings").optional(),
  aiCreditBudgetUsd: z.number().nonnegative().nullable(),
  aiCreditBudgetStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  aiUsdToLocalRate: z.number().positive(),
  aiLocalCurrencyCode: z.string().trim().min(1).max(8).default("GTQ"),
  aiBillingProjectLabel: z.string().max(80).default(""),
  aiLowBalanceAlertUsd: z.number().nonnegative().max(10_000).optional(),
});

const syncBalanceSchema = z.object({
  mode: z.literal("sync_balance"),
  exactBalanceUsd: z.number().min(0).max(100_000),
  lowBalanceAlertUsd: z.number().min(0).max(10_000).optional(),
  note: z.string().max(120).optional(),
  aiUsdToLocalRate: z.number().positive().optional(),
  aiLocalCurrencyCode: z.string().trim().min(1).max(8).optional(),
  aiBillingProjectLabel: z.string().max(80).optional(),
});

const addTopupSchema = z.object({
  mode: z.literal("add_topup"),
  topupAmountUsd: z.number().positive().max(100_000),
  note: z.string().max(120).optional(),
});

const putBodySchema = z.union([
  syncBalanceSchema,
  addTopupSchema,
  updateSettingsSchema,
]);

export async function GET() {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ visible: false }, { status: 401 });
    }

    // Strict operator-only visibility check before touching ai_usage_logs
    if (!canViewAiUsagePanel(user.email)) {
      return NextResponse.json({ visible: false });
    }

    const data = await getAiUsageDashboardData(user.id);
    return NextResponse.json({ visible: true, data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error cargando telemetría IA." },
      { status: 500 }
    );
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

    // Double enforcement on mutation endpoint
    if (!canViewAiUsagePanel(user.email)) {
      return NextResponse.json(
        { error: "No autorizado para gestionar presupuesto de telemetría IA." },
        { status: 403 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = putBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Configuración de presupuesto inválida.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    if (parsed.data.mode === "sync_balance") {
      await syncAiStudioBalance(user.id, parsed.data);
    } else if (parsed.data.mode === "add_topup") {
      await recordAiStudioTopup(user.id, parsed.data);
    } else {
      await updateAiUsageSettings(user.id, parsed.data);
    }

    const data = await getAiUsageDashboardData(user.id);
    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo guardar el presupuesto IA." },
      { status: 500 }
    );
  }
}
