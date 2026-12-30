import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import { CLIENT_MAINTENANCE_CURRENCIES } from "@/features/client-maintenance/types";
import {
  deleteMaintenanceContractForOwner,
  findMaintenanceContractById,
  listEnrichedMaintenanceEventsForOwner,
  recordMaintenanceEventFeesForOwner,
  rotateMaintenanceContractTokenForOwner,
  updateMaintenanceContractForOwner,
} from "@/features/client-maintenance/services/maintenance-billing-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchContractSchema = z.object({
  action: z.enum(["update", "cancel"]).optional().default("update"),
  client_name: z.string().trim().min(1).max(120).optional(),
  project_name: z.string().trim().min(1).max(160).optional(),
  client_email: z.string().trim().email().max(254).optional().or(z.literal("")),
  client_phone: z.string().trim().max(32).optional(),
  client_nit: z.string().trim().max(32).optional(),
  amount: z.number().positive().max(1_000_000).optional(),
  billing_interval_days: z.number().int().min(7).max(365).optional(),
  currency: z.enum(CLIENT_MAINTENANCE_CURRENCIES).optional(),
  is_invoiced: z.boolean().optional(),
  next_due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  allowed_return_origin: z.string().trim().min(8).max(255).optional(),
  notes: z.string().max(1000).optional(),
});

const postActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("rotate_token"),
  }),
  z.object({
    action: z.literal("record_event_fees"),
    event_id: z.string().uuid(),
  }),
]);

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

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireOwner();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json(
        { error: "ID de contrato inválido." },
        { status: 400 }
      );
    }

    const contract = await findMaintenanceContractById(id);
    if (!contract || contract.owner_user_id !== auth.user.id) {
      return NextResponse.json(
        { error: "No se encontró el contrato de mantenimiento." },
        { status: 404 }
      );
    }

    const events = await listEnrichedMaintenanceEventsForOwner(
      auth.user.id,
      contract.id,
      50
    );
    return NextResponse.json(
      { contract, events },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo cargar el detalle del contrato.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = performance.now();
  let outcome = "error";
  let actionTag = "update";

  try {
    const auth = await requireOwner();
    if (!auth.ok) {
      outcome = "unauthorized";
      return auth.response;
    }

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "ID de contrato inválido." },
        { status: 400 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = patchContractSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        {
          error: "Cambios inválidos para el contrato.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    actionTag = parsed.data.action;
    const result = await updateMaintenanceContractForOwner(
      auth.user.id,
      id,
      parsed.data
    );
    outcome = "success";
    metric("client_maintenance.contracts.mutated", 1, {
      action: actionTag,
      outcome: "success",
    });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    metric("client_maintenance.contracts.mutated", 1, {
      action: actionTag,
      outcome: "error",
    });
    const msg =
      err instanceof Error ? err.message : "No se pudo actualizar el contrato.";
    const status = msg.includes("No se encontró")
      ? 404
      : msg.includes("origen permitido")
        ? 400
        : 500;
    return NextResponse.json({ error: msg }, { status });
  } finally {
    metric(
      "client_maintenance.contracts.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: actionTag, outcome }
    );
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const auth = await requireOwner();
    if (!auth.ok) {
      outcome = "unauthorized";
      return auth.response;
    }

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "ID de contrato inválido." },
        { status: 400 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = postActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Acción inválida." },
        { status: 400 }
      );
    }

    if (parsed.data.action === "record_event_fees") {
      const feeRes = await recordMaintenanceEventFeesForOwner(
        auth.user.id,
        id,
        parsed.data.event_id
      );
      outcome = "success";
      metric("client_maintenance.contracts.mutated", 1, {
        action: "record_event_fees",
        outcome: "success",
      });
      return NextResponse.json(feeRes, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const { contract, plainToken } =
      await rotateMaintenanceContractTokenForOwner(auth.user.id, id);
    outcome = "success";
    metric("client_maintenance.contracts.mutated", 1, {
      action: "rotate_token",
      outcome: "success",
    });

    return NextResponse.json(
      { contract, plain_token: plainToken },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    metric("client_maintenance.contracts.mutated", 1, {
      action: "rotate_token",
      outcome: "error",
    });
    const msg =
      err instanceof Error ? err.message : "No se pudo rotar el token.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("No se encontró") ? 404 : 500 }
    );
  } finally {
    metric(
      "client_maintenance.contracts.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "rotate_token", outcome }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const auth = await requireOwner();
    if (!auth.ok) {
      outcome = "unauthorized";
      return auth.response;
    }

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "ID de contrato inválido." },
        { status: 400 }
      );
    }

    const body = (await request.json().catch(() => null)) as {
      delete_pending_receivable?: boolean;
    } | null;

    const result = await deleteMaintenanceContractForOwner(auth.user.id, id, {
      deletePendingReceivable: body?.delete_pending_receivable ?? true,
    });
    outcome = "success";
    metric("client_maintenance.contracts.mutated", 1, {
      action: "delete",
      outcome: "success",
    });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    metric("client_maintenance.contracts.mutated", 1, {
      action: "delete",
      outcome: "error",
    });
    const msg =
      err instanceof Error ? err.message : "No se pudo eliminar el contrato.";
    const status = msg.includes("No se encontró")
      ? 404
      : msg.includes("Primero cancela") || msg.includes("Cancélalo")
        ? 409
        : 500;
    return NextResponse.json({ error: msg }, { status });
  } finally {
    metric(
      "client_maintenance.contracts.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "delete", outcome }
    );
  }
}
