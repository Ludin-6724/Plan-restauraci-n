import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { FINANCE_ACCOUNT_TYPES } from "@/features/finance/types";
import { ACCOUNT_COLOR_KEYS } from "@/features/finance/utils/account-colors";
import {
  createFinanceAccount,
  listFinanceAccounts,
} from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createAccountSchema = z.object({
  name: z.string().trim().min(1).max(120),
  account_type: z.enum(FINANCE_ACCOUNT_TYPES),
  institution: z.string().max(100).optional().default(""),
  last4: z.string().max(10).optional().default(""),
  currency: z.string().trim().min(1).max(8).optional(),
  current_balance: z.number().finite().optional().default(0),
  available_credit: z.number().finite().nullable().optional(),
  secondary_currency: z.string().trim().min(1).max(8).nullable().optional(),
  secondary_balance: z.number().finite().optional().default(0),
  secondary_available_credit: z.number().finite().nullable().optional(),
  secondary_statement_balance: z.number().nonnegative().nullable().optional(),
  secondary_minimum_payment: z.number().nonnegative().nullable().optional(),
  credit_limit: z.number().nonnegative().nullable().optional(),
  statement_balance: z.number().nonnegative().nullable().optional(),
  minimum_payment: z.number().nonnegative().nullable().optional(),
  monthly_interest_rate_pct: z.number().min(0).max(25).nullable().optional(),
  cut_off_day: z.number().int().min(1).max(31).nullable().optional(),
  payment_due_day: z.number().int().min(1).max(31).nullable().optional(),
  reminder_days_before: z.array(z.number().int().min(0).max(30)).max(6).optional(),
  cut_off_reminder_enabled: z.boolean().optional(),
  last_statement_captured_at: z.string().nullable().optional(),
  notes: z.string().max(1000).optional().default(""),
  is_default: z.boolean().optional().default(false),
  is_favorite: z.boolean().optional().default(false),
  sort_order: z.number().int().min(0).max(10000).optional().default(0),
  color_key: z.enum(["", ...ACCOUNT_COLOR_KEYS]).optional().default(""),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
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
    const accounts = await listFinanceAccounts(user.id);
    return NextResponse.json({ accounts });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudieron cargar las cuentas." },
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
    const parsed = createAccountSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos de cuenta/tarjeta inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const { today, ...input } = parsed.data;
    const account = await createFinanceAccount(user.id, input, today);

    outcome = "success";
    metric("finance.accounts.mutated", 1, {
      action: "create",
      type: input.account_type,
      outcome: "success",
    });
    return NextResponse.json({ account }, { status: 201 });
  } catch (err) {
    metric("finance.accounts.mutated", 1, { action: "create", outcome: "error" });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo crear la cuenta." },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.accounts.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "create", outcome }
    );
  }
}
