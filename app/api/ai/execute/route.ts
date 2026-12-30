import { after, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import { isFinanceSaasAllowedOperation } from "@/features/ai-agent/services/quota-guard";
import { DisciplineGateError } from "@/features/options-trading/services/trading-repository";
import { bosqueOperationSchema } from "@/features/ai-agent/types/bosque-operations";
import { hydrateAgentContext } from "@/features/ai-agent/services/context-hydrator";
import { executeBosqueOperation } from "@/features/ai-agent/services/operation-executor";
import { logAiUsageSafely } from "@/features/ai-agent/services/usage-service";
import { scopeForSingleOperation } from "@/features/ai-agent/utils/context-scope";
import { localDateIsoFromUtc } from "@/features/ai-agent/utils/spanish-datetime-parser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const executeBodySchema = z.object({
  operation: bosqueOperationSchema,
  clientDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  clientTimezoneOffsetMin: z.number().int().min(-840).max(840).optional().default(360),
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
    const parsed = executeBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Operación inválida para ejecutar.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const isOwner = isBosqueOwnerEmail(user.email, { allowWhenUnconfigured: true });
    if (
      !isOwner &&
      !isFinanceSaasAllowedOperation(parsed.data.operation.operation_type)
    ) {
      outcome = "forbidden";
      return NextResponse.json(
        { error: "Esta operación solo está disponible para el módulo de Finanzas." },
        { status: 403 }
      );
    }

    const now = new Date();
    const today =
      parsed.data.clientDate ??
      localDateIsoFromUtc(now.toISOString(), parsed.data.clientTimezoneOffsetMin);
    const hydrated = await hydrateAgentContext({
      userId: user.id,
      today,
      nowIso: now.toISOString(),
      clientTimezoneOffsetMin: parsed.data.clientTimezoneOffsetMin,
      scope: scopeForSingleOperation(parsed.data.operation.operation_type),
      isSaasCustomer: !isOwner,
    });

    const receipt = await executeBosqueOperation({
      userId: user.id,
      operation: parsed.data.operation,
      catalogs: hydrated.catalogs,
      clientTimezoneOffsetMin: parsed.data.clientTimezoneOffsetMin,
      isSaasCustomer: !isOwner,
    });

    if (receipt.advisorUsage) {
      const uid = user.id;
      const advMeta = receipt.advisorUsage;
      after(async () => {
        await logAiUsageSafely({
          userId: uid,
          status: "ok",
          featureSource: "options_health_advisor",
          conversationAction: "AGENT_TRADE_HEALTH_ADVISOR",
          operationsCount: 1,
          usage: advMeta,
          hasImage: false,
        });
      });
    }

    outcome = "success";
    metric("ai_agent.execute.completed", 1, {
      outcome: "success",
      operation_type: parsed.data.operation.operation_type,
    });

    return NextResponse.json({
      ...receipt,
      catalogs: hydrated.catalogs,
    });
  } catch (err) {
    if (err instanceof DisciplineGateError) {
      outcome = "rejected";
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    metric("ai_agent.execute.completed", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo ejecutar la operación confirmada.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "ai_agent.execute.duration_ms",
      Math.round(performance.now() - startedAt),
      { outcome }
    );
  }
}
