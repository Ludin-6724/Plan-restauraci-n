import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import {
  listOwnerSaasDashboard,
  updateOwnerSaasBankDetails,
} from "@/features/finance-saas/services/saas-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const updateBankSchema = z.object({
  bankName: z.string().trim().min(2).max(120),
  accountType: z.string().trim().min(2).max(60),
  accountNumber: z.string().trim().min(4).max(80),
  accountHolder: z.string().trim().min(2).max(120),
  founderPriceGtq: z.number().positive().max(10_000),
  cardPriceGtq: z.number().min(0).max(10_000).optional(),
});

const monthParamSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}$/, "Formato de mes inválido (YYYY-MM).");

export async function GET(request: Request) {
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
    if (!isBosqueOwnerEmail(user.email)) {
      outcome = "forbidden";
      return NextResponse.json(
        { error: "Acceso restringido al propietario." },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const rawMonth = url.searchParams.get("month");
    let month: string | undefined;
    if (rawMonth !== null && rawMonth.trim() !== "") {
      const parsedMonth = monthParamSchema.safeParse(rawMonth);
      if (!parsedMonth.success) {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "Parámetro month inválido. Usa YYYY-MM." },
          { status: 400 }
        );
      }
      month = parsedMonth.data;
    }

    const dashboard = await listOwnerSaasDashboard(user.id, { month });
    outcome = "success";
    metric("finance_saas.admin.loaded", 1, { outcome: "success" });
    return NextResponse.json(dashboard, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    metric("finance_saas.admin.loaded", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo cargar la bandeja de pagos SaaS.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "admin_list", outcome }
    );
  }
}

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
    if (!isBosqueOwnerEmail(user.email)) {
      outcome = "forbidden";
      return NextResponse.json({ error: "Acceso restringido al propietario." }, { status: 403 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = updateBankSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Revisa los datos bancarios ingresados.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const bankDetails = await updateOwnerSaasBankDetails(user.id, parsed.data);
    outcome = "success";
    metric("finance_saas.admin.bank_updated", 1, { outcome: "success" });
    return NextResponse.json({ bankDetails });
  } catch (err) {
    metric("finance_saas.admin.bank_updated", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudieron guardar los datos bancarios.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "admin_bank_update", outcome }
    );
  }
}
