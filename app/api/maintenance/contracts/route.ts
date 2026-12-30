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
} from "@/features/client-maintenance/types";
import { computeMaintenanceSummary } from "@/features/client-maintenance/utils/maintenance-rules";
import {
  createMaintenanceContractForOwner,
  enrichMaintenanceContractsForOwner,
  listMaintenanceContractsByOwner,
} from "@/features/client-maintenance/services/maintenance-billing-service";
import { listExternalBillingAppsByOwner } from "@/features/client-maintenance/services/billing-hub-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createContractSchema = z.object({
  client_name: z.string().trim().min(1).max(120),
  project_name: z.string().trim().min(1).max(160),
  client_email: z.string().trim().email().max(254).optional().or(z.literal("")),
  client_phone: z.string().trim().max(32).optional().default(""),
  client_nit: z.string().trim().max(32).optional().default("CF"),
  amount: z.number().positive().max(1_000_000).default(DEFAULT_MAINTENANCE_AMOUNT),
  billing_interval_days: z
    .number()
    .int()
    .min(7)
    .max(365)
    .default(DEFAULT_MAINTENANCE_INTERVAL_DAYS),
  currency: z
    .enum(CLIENT_MAINTENANCE_CURRENCIES)
    .default(DEFAULT_MAINTENANCE_CURRENCY),
  is_invoiced: z.boolean().default(true),
  next_due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  allowed_return_origin: z.string().trim().min(8).max(255),
  notes: z.string().max(1000).optional().default(""),
});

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
    if (!isBosqueOwnerEmail(user.email)) {
      outcome = "forbidden";
      return NextResponse.json(
        { error: "Acceso restringido al propietario." },
        { status: 403 }
      );
    }

    const [rawContracts, apps] = await Promise.all([
      listMaintenanceContractsByOwner(user.id),
      listExternalBillingAppsByOwner(user.id),
    ]);
    const { contracts, recurrenteAccount } =
      await enrichMaintenanceContractsForOwner(user.id, rawContracts);
    const summary = computeMaintenanceSummary(contracts);
    outcome = "success";
    metric("client_maintenance.contracts.loaded", 1, { outcome: "success" });
    return NextResponse.json(
      { contracts, summary, apps, recurrenteAccount },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    metric("client_maintenance.contracts.loaded", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudieron cargar los contratos de mantenimiento.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "client_maintenance.contracts.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "list", outcome }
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
    if (!isBosqueOwnerEmail(user.email)) {
      outcome = "forbidden";
      return NextResponse.json(
        { error: "Acceso restringido al propietario." },
        { status: 403 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = createContractSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        {
          error: "Datos del contrato de mantenimiento inválidos.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const { contract, plainToken } = await createMaintenanceContractForOwner(
      user.id,
      parsed.data
    );
    outcome = "success";
    metric("client_maintenance.contracts.mutated", 1, {
      action: "create",
      currency: contract.currency,
      outcome: "success",
    });

    return NextResponse.json(
      { contract, plain_token: plainToken },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    metric("client_maintenance.contracts.mutated", 1, {
      action: "create",
      outcome: "error",
    });
    const msg =
      err instanceof Error
        ? err.message
        : "No se pudo crear el contrato de mantenimiento.";
    const status = msg.includes("origen permitido") ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  } finally {
    metric(
      "client_maintenance.contracts.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "create", outcome }
    );
  }
}
