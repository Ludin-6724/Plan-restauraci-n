import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { upsertFinanceCategoryBudgets } from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const budgetPatchSchema = z.object({
  budgets: z
    .array(
      z.object({
        slug: z.string().trim().min(1).max(60),
        monthly_budget: z.number().min(0).max(100_000_000).nullable(),
        name: z.string().trim().max(80).optional(),
      })
    )
    .min(1)
    .max(50),
});

export async function PUT(request: Request) {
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
    const parsed = budgetPatchSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Presupuestos inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const categories = await upsertFinanceCategoryBudgets(
      user.id,
      parsed.data.budgets
    );
    outcome = "success";
    metric("finance.budgets.updated", parsed.data.budgets.length, {
      outcome: "success",
    });
    return NextResponse.json({ categories });
  } catch (err) {
    metric("finance.budgets.updated", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudieron guardar los presupuestos.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.budgets.duration_ms",
      Math.round(performance.now() - startedAt),
      { outcome }
    );
  }
}
