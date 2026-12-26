import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import {
  createCustomActionPlan,
  createOrGetSaasFinanceTemplatePlan,
  listActionPlansWithSteps,
} from "@/features/action-plan/services/action-plan-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createPlanSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("template"),
    templateKey: z.literal("saas-finanzas-gt"),
  }),
  z.object({
    mode: z.literal("custom"),
    title: z.string().trim().min(2).max(140),
    description: z.string().trim().max(500).optional().default(""),
    target_price_gtq: z.number().nonnegative().max(1_000_000).nullable().optional(),
    target_clients: z.number().int().nonnegative().max(1_000_000).nullable().optional(),
  }),
]);

export async function GET() {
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
    if (!isBosqueOwnerEmail(user.email, { allowWhenUnconfigured: true })) {
      outcome = "forbidden";
      return NextResponse.json({ error: "Acceso restringido." }, { status: 403 });
    }

    const plans = await listActionPlansWithSteps(user.id);
    outcome = "success";
    metric("action_plan.loaded", 1, { outcome: "success" });
    return NextResponse.json({ plans });
  } catch (err) {
    metric("action_plan.loaded", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudieron cargar los planes de acción.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "action_plan.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "list", outcome }
    );
  }
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  let outcome = "error";
  let modeTag = "unknown";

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
    if (!isBosqueOwnerEmail(user.email, { allowWhenUnconfigured: true })) {
      outcome = "forbidden";
      return NextResponse.json({ error: "Acceso restringido." }, { status: 403 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = createPlanSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos del plan de acción inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    modeTag = parsed.data.mode;

    if (parsed.data.mode === "template") {
      const { plan, created } = await createOrGetSaasFinanceTemplatePlan(user.id);
      outcome = "success";
      metric("action_plan.mutated", 1, {
        action: "seed_template",
        outcome: "success",
      });
      return NextResponse.json({ plan, created }, { status: created ? 201 : 200 });
    }

    const plan = await createCustomActionPlan(user.id, parsed.data);
    outcome = "success";
    metric("action_plan.mutated", 1, {
      action: "create_plan",
      outcome: "success",
    });
    return NextResponse.json({ plan, created: true }, { status: 201 });
  } catch (err) {
    metric("action_plan.mutated", 1, { action: modeTag, outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo crear el plan de acción.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "action_plan.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: modeTag, outcome }
    );
  }
}
