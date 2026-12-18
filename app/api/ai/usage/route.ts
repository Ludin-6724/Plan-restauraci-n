import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { canViewAiUsagePanel } from "@/features/ai-agent/utils/usage-access";
import {
  getAiUsageDashboardData,
  updateAiUsageSettings,
} from "@/features/ai-agent/services/usage-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const updateSettingsSchema = z.object({
  aiCreditBudgetUsd: z.number().nonnegative().nullable(),
  aiCreditBudgetStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  aiUsdToLocalRate: z.number().positive(),
  aiLocalCurrencyCode: z.string().trim().min(1).max(8).default("USD"),
  aiBillingProjectLabel: z.string().max(80).default(""),
});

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
    const parsed = updateSettingsSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Configuración de presupuesto inválida.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    await updateAiUsageSettings(user.id, parsed.data);
    const data = await getAiUsageDashboardData(user.id);
    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo guardar el presupuesto IA." },
      { status: 500 }
    );
  }
}
