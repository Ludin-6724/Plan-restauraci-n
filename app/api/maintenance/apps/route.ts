import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import {
  CLIENT_MAINTENANCE_CURRENCIES,
  DEFAULT_MAINTENANCE_AMOUNT,
  DEFAULT_MAINTENANCE_CURRENCY,
  DEFAULT_MAINTENANCE_INTERVAL_DAYS,
  DEFAULT_SAAS_TRIAL_DAYS,
} from "@/features/client-maintenance/types";
import {
  createExternalBillingAppForOwner,
  listExternalBillingAppsByOwner,
} from "@/features/client-maintenance/services/billing-hub-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createAppSchema = z.object({
  display_name: z.string().trim().min(2).max(120),
  slug: z.string().trim().max(63).optional(),
  default_amount: z
    .number()
    .positive()
    .max(1_000_000)
    .default(DEFAULT_MAINTENANCE_AMOUNT),
  default_interval_days: z
    .number()
    .int()
    .min(7)
    .max(365)
    .default(DEFAULT_MAINTENANCE_INTERVAL_DAYS),
  default_currency: z
    .enum(CLIENT_MAINTENANCE_CURRENCIES)
    .default(DEFAULT_MAINTENANCE_CURRENCY),
  trial_days: z.number().int().min(0).max(60).default(DEFAULT_SAAS_TRIAL_DAYS),
  is_invoiced: z.boolean().default(true),
  allowed_return_origin: z.string().trim().min(8).max(255),
});

async function requireOwner() {
  const sb = await createClient();
  const {
    data: { user },
    error,
  } = await sb.auth.getUser();
  if (error || !user) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "No autenticado." }, { status: 401 }),
    };
  }
  if (!isBosqueOwnerEmail(user.email)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: "Acceso restringido al propietario." },
        { status: 403 }
      ),
    };
  }
  return { ok: true as const, user };
}

export async function GET() {
  try {
    const auth = await requireOwner();
    if (!auth.ok) return auth.response;

    const apps = await listExternalBillingAppsByOwner(auth.user.id);
    return NextResponse.json(
      { apps },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudieron cargar las apps conectadas.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const auth = await requireOwner();
    if (!auth.ok) {
      outcome = "unauthorized";
      return auth.response;
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = createAppSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos de la app SaaS inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const { app, plainApiKey } = await createExternalBillingAppForOwner(
      auth.user.id,
      parsed.data
    );
    outcome = "success";
    metric("billing_hub.apps.mutated", 1, { action: "create", outcome: "success" });

    return NextResponse.json(
      { app, plain_api_key: plainApiKey },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    metric("billing_hub.apps.mutated", 1, { action: "create", outcome: "error" });
    const msg =
      err instanceof Error ? err.message : "No se pudo crear la app conectada.";
    const status =
      msg.includes("slug") || msg.includes("origen permitido") ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  } finally {
    metric(
      "billing_hub.apps.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "create", outcome }
    );
  }
}
