import { after, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import { logAiUsageSafely } from "@/features/ai-agent/services/usage-service";
import { AiQuotaError, assertAiQuota } from "@/features/ai-agent/services/quota-guard";
import {
  getFinanceOverview,
  listFinanceCoachReports,
  saveFinanceCoachReport,
} from "@/features/finance/services/finance-repository";
import { computeStewardshipSnapshot } from "@/features/finance/engine/stewardship-engine";
import { generateStewardshipBriefing } from "@/features/finance/services/stewardship-coach";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const postSchema = z.object({
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  triggerKind: z.enum(["manual", "income_event"]).optional().default("manual"),
  incomingAmountInBase: z.number().finite().positive().max(10_000_000).nullable().optional(),
});

export async function GET(request: Request) {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const url = new URL(request.url);
    const todayParam = url.searchParams.get("today");
    const today =
      todayParam && /^\d{4}-\d{2}-\d{2}$/.test(todayParam)
        ? todayParam
        : new Date().toISOString().slice(0, 10);

    const [overview, reports] = await Promise.all([
      getFinanceOverview({ userId: user.id, today }),
      listFinanceCoachReports(user.id, 6),
    ]);

    const isOwner = isBosqueOwnerEmail(user.email, { allowWhenUnconfigured: true });
    const snapshot = computeStewardshipSnapshot(overview, {
      isSaasCustomer: !isOwner,
    });
    return NextResponse.json({ snapshot, reports });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo cargar el diagnóstico financiero.",
      },
      { status: 500 }
    );
  }
}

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

    const { isOwner } = await assertAiQuota({
      userId: user.id,
      email: user.email,
      displayName:
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : null,
      feature: "finance_stewardship_coach",
    });

    const rawBody = await request.json().catch(() => ({}));
    const parsed = postSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Parámetros inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const today = parsed.data.today ?? new Date().toISOString().slice(0, 10);
    const overview = await getFinanceOverview({ userId: user.id, today });
    const coachRes = await generateStewardshipBriefing({
      overview,
      incomingAmountInBase: parsed.data.incomingAmountInBase ?? null,
      isSaasCustomer: !isOwner,
    });

    const saved = await saveFinanceCoachReport({
      userId: user.id,
      triggerKind: parsed.data.triggerKind,
      snapshot: coachRes.snapshot,
      briefing: coachRes.briefing,
    });

    if (coachRes.usage) {
      const uid = user.id;
      const usageMeta = coachRes.usage;
      after(async () => {
        await logAiUsageSafely({
          userId: uid,
          status: "ok",
          featureSource: "finance_stewardship_coach",
          conversationAction: "FINANCE_STEWARDSHIP_COACH",
          operationsCount: coachRes.briefing.priorityActions.length,
          usage: usageMeta,
          hasImage: false,
        });
      });
    }

    outcome = "success";
    metric("finance.stewardship.generated", 1, {
      trigger: parsed.data.triggerKind,
      stage: coachRes.snapshot.stage.code,
      fallback: String(coachRes.usedDeterministicFallback),
    });

    return NextResponse.json({
      snapshot: coachRes.snapshot,
      report: saved,
      briefing: coachRes.briefing,
    });
  } catch (err) {
    if (err instanceof AiQuotaError) {
      outcome = err.status === 402 ? "payment_required" : "quota_exceeded";
      metric("finance.stewardship.generated", 1, { outcome });
      return NextResponse.json(
        {
          error: err.message,
          quota: { used: err.used, limit: err.limit, resetsAt: err.resetsAt },
        },
        { status: err.status }
      );
    }
    metric("finance.stewardship.generated", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo generar el análisis financiero.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.stewardship.duration_ms",
      Math.round(performance.now() - startedAt),
      { outcome }
    );
  }
}
