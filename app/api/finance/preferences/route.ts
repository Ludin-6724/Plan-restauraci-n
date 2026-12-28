import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  ONBOARDING_GOALS,
  RECURRENTE_INVOICE_MODES,
  SAT_TAX_REGIMES,
} from "@/features/finance/types";
import {
  getOrInitFinancePreferences,
  updateFinancePreferences,
} from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchPrefsSchema = z.object({
  base_currency: z.string().trim().min(1).max(8).optional(),
  fx_rates: z.record(z.string(), z.number().positive()).optional(),
  default_expense_account_id: z.string().uuid().nullable().optional(),
  reminder_hour_local: z
    .string()
    .regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/)
    .optional(),
  default_card_reminder_days: z.array(z.number().int().min(0).max(30)).max(6).optional(),
  default_sub_reminder_days: z.array(z.number().int().min(0).max(30)).max(6).optional(),
  sync_due_dates_to_calendar: z.boolean().optional(),
  weekly_digest_enabled: z.boolean().optional(),
  weekly_digest_day: z.union([z.literal(0), z.literal(1)]).optional(),
  monthly_essential_expenses: z.number().finite().nonnegative().max(1_000_000).optional(),
  emergency_fund_months: z.number().int().min(1).max(24).optional(),
  giving_pct: z.number().finite().min(0).max(50).optional(),
  stewardship_enabled: z.boolean().optional(),
  sat_tax_enabled: z.boolean().optional(),
  sat_tax_regime: z.enum(SAT_TAX_REGIMES).optional(),
  sat_tax_rate_pct: z.number().finite().min(0).max(50).optional(),
  sat_reminder_days: z.array(z.number().int().min(1).max(31)).max(6).optional(),
  recurrente_holding_account_id: z.string().uuid().nullable().optional(),
  recurrente_invoice_mode: z.enum(RECURRENTE_INVOICE_MODES).optional(),
  onboarding_tour_version: z.number().int().min(1).max(100).nullable().optional(),
  onboarding_tour_completed_at: z.string().datetime().nullable().optional(),
  onboarding_goal: z.enum(ONBOARDING_GOALS).nullable().optional(),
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
    const preferences = await getOrInitFinancePreferences(user.id);
    return NextResponse.json({ preferences });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudieron cargar preferencias." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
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
    const parsed = patchPrefsSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Preferencias inválidas.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const preferences = await updateFinancePreferences(user.id, parsed.data);
    outcome = "success";
    metric("finance.preferences.updated", 1, { outcome: "success" });
    if (
      parsed.data.onboarding_tour_completed_at !== undefined ||
      parsed.data.onboarding_goal !== undefined
    ) {
      metric("finance.onboarding.tour_updated", 1, {
        completed: String(Boolean(parsed.data.onboarding_tour_completed_at)),
        goal: parsed.data.onboarding_goal ?? "unset",
      });
    }
    return NextResponse.json({ preferences });
  } catch (err) {
    metric("finance.preferences.updated", 1, { outcome: "error" });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudieron guardar preferencias." },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.preferences.duration_ms",
      Math.round(performance.now() - startedAt),
      { outcome }
    );
  }
}
