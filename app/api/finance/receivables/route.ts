import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  FINANCE_INVOICE_SOURCES,
  FINANCE_RECEIVABLE_CATEGORIES,
} from "@/features/finance/types";
import {
  createFinanceReceivable,
  listFinanceReceivables,
} from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createReceivableSchema = z.object({
  client_name: z.string().trim().min(1).max(120),
  project_title: z.string().trim().max(160).optional(),
  category: z.enum(FINANCE_RECEIVABLE_CATEGORIES).optional().default("project"),
  currency: z.string().trim().min(1).max(8).optional(),
  original_amount: z.number().positive(),
  received_amount: z.number().nonnegative().optional(),
  expected_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  reminder_days_before: z.array(z.number().int().min(0).max(30)).max(6).optional(),
  notes: z.string().max(1000).optional().default(""),
  is_invoiced: z.boolean().optional().default(false),
  invoice_source: z.enum(FINANCE_INVOICE_SOURCES).optional().default(""),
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
    const receivables = await listFinanceReceivables(user.id, true);
    return NextResponse.json({ receivables });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudieron cargar las cuentas por cobrar.",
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

    const rawBody = await request.json().catch(() => null);
    const parsed = createReceivableSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos de la cuenta por cobrar inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const receivable = await createFinanceReceivable(user.id, parsed.data);
    outcome = "success";
    metric("finance.receivables.mutated", 1, {
      action: "create",
      category: receivable.category,
      outcome: "success",
    });
    return NextResponse.json({ receivable }, { status: 201 });
  } catch (err) {
    metric("finance.receivables.mutated", 1, { action: "create", outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo guardar la cuenta por cobrar.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.receivables.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "create", outcome }
    );
  }
}
