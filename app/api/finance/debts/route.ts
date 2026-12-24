import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { FINANCE_DEBT_CATEGORIES } from "@/features/finance/types";
import {
  createFinanceDebt,
  listFinanceDebts,
} from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createDebtSchema = z.object({
  creditor: z.string().trim().min(1).max(120),
  title: z.string().trim().max(140).optional(),
  category: z.enum(FINANCE_DEBT_CATEGORIES).optional().default("person"),
  currency: z.string().trim().min(1).max(8).optional(),
  original_amount: z.number().positive(),
  remaining_balance: z.number().nonnegative().optional(),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  monthly_payment: z.number().positive().nullable().optional(),
  reminder_days_before: z.array(z.number().int().min(0).max(30)).max(6).optional(),
  notes: z.string().max(1000).optional().default(""),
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
    const debts = await listFinanceDebts(user.id, true);
    return NextResponse.json({ debts });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudieron cargar las deudas." },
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

    const rawBody = await request.json().catch(() => null);
    const parsed = createDebtSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos de la deuda inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const debt = await createFinanceDebt(user.id, parsed.data);
    outcome = "success";
    metric("finance.debts.mutated", 1, {
      action: "create",
      category: debt.category,
      outcome: "success",
    });
    return NextResponse.json({ debt }, { status: 201 });
  } catch (err) {
    metric("finance.debts.mutated", 1, { action: "create", outcome: "error" });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo guardar la deuda." },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.debts.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "create", outcome }
    );
  }
}
