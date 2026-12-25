import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  FINANCE_RECURRING_AMOUNT_MODES,
  FINANCE_RECURRING_FREQUENCIES,
  FINANCE_RECURRING_KINDS,
} from "@/features/finance/types";
import { createFinanceRecurringItem } from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createRecurringSchema = z
  .object({
    kind: z.enum(FINANCE_RECURRING_KINDS).optional().default("subscription"),
    name: z.string().trim().min(1).max(140),
    amount_mode: z.enum(FINANCE_RECURRING_AMOUNT_MODES).optional().default("fixed"),
    amount: z.number().positive().nullable().optional().default(null),
    currency: z.string().trim().min(1).max(8).optional(),
    category_slug: z.string().trim().max(60).nullable().optional(),
    account_id: z.string().uuid().nullable().optional(),
    frequency: z.enum(FINANCE_RECURRING_FREQUENCIES).optional().default("monthly"),
    billing_day: z.number().int().min(1).max(31).nullable().optional(),
    next_due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    reminder_days_before: z.array(z.number().int().min(0).max(30)).max(6).optional(),
    auto_log: z.boolean().optional().default(false),
    total_installments: z.number().int().min(1).max(360).nullable().optional(),
    paid_installments: z.number().int().min(0).max(360).optional().default(0),
    notes: z.string().max(1000).optional().default(""),
    today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.amount_mode === "fixed" && (data.amount === null || data.amount <= 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["amount"],
        message: "Ingresa un monto mayor a 0 para un gasto recurrente fijo.",
      });
    }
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
    const parsed = createRecurringSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos del compromiso recurrente inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const { today, ...input } = parsed.data;
    const item = await createFinanceRecurringItem(user.id, input, today);
    outcome = "success";
    metric("finance.recurring.mutated", 1, { action: "create", outcome: "success" });
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    metric("finance.recurring.mutated", 1, { action: "create", outcome: "error" });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo crear el compromiso." },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.recurring.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "create", outcome }
    );
  }
}
