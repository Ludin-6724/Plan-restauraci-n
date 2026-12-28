import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import { CLIENT_MAINTENANCE_CURRENCIES } from "@/features/client-maintenance/types";
import {
  deleteExternalBillingAppForOwner,
  rotateExternalBillingAppKeyForOwner,
  updateExternalBillingAppForOwner,
} from "@/features/client-maintenance/services/billing-hub-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchAppSchema = z.object({
  display_name: z.string().trim().min(2).max(120).optional(),
  default_amount: z.number().positive().max(1_000_000).optional(),
  default_interval_days: z.number().int().min(7).max(365).optional(),
  default_currency: z.enum(CLIENT_MAINTENANCE_CURRENCIES).optional(),
  trial_days: z.number().int().min(0).max(60).optional(),
  is_invoiced: z.boolean().optional(),
  allowed_return_origin: z.string().trim().min(8).max(255).optional(),
  active: z.boolean().optional(),
});

const postAppActionSchema = z.object({
  action: z.literal("rotate_key"),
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

export async function PATCH(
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
      return NextResponse.json({ error: "ID de app inválido." }, { status: 400 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = patchAppSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Cambios inválidos para la app.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const app = await updateExternalBillingAppForOwner(
      auth.user.id,
      id,
      parsed.data
    );
    outcome = "success";
    metric("billing_hub.apps.mutated", 1, { action: "update", outcome: "success" });
    return NextResponse.json(
      { app },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    metric("billing_hub.apps.mutated", 1, { action: "update", outcome: "error" });
    const msg =
      err instanceof Error ? err.message : "No se pudo actualizar la app.";
    const status = msg.includes("No se encontró")
      ? 404
      : msg.includes("origen permitido")
        ? 400
        : 500;
    return NextResponse.json({ error: msg }, { status });
  } finally {
    metric(
      "billing_hub.apps.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "update", outcome }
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
      return NextResponse.json({ error: "ID de app inválido." }, { status: 400 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = postAppActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json({ error: "Acción inválida." }, { status: 400 });
    }

    const { app, plainApiKey } = await rotateExternalBillingAppKeyForOwner(
      auth.user.id,
      id
    );
    outcome = "success";
    metric("billing_hub.apps.mutated", 1, {
      action: "rotate_key",
      outcome: "success",
    });

    return NextResponse.json(
      { app, plain_api_key: plainApiKey },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    metric("billing_hub.apps.mutated", 1, {
      action: "rotate_key",
      outcome: "error",
    });
    const msg =
      err instanceof Error ? err.message : "No se pudo rotar la llave.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("No se encontró") ? 404 : 500 }
    );
  } finally {
    metric(
      "billing_hub.apps.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "rotate_key", outcome }
    );
  }
}

export async function DELETE(
  _request: Request,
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
      return NextResponse.json({ error: "ID de app inválido." }, { status: 400 });
    }

    const result = await deleteExternalBillingAppForOwner(auth.user.id, id);
    outcome = "success";
    metric("billing_hub.apps.mutated", 1, { action: "delete", outcome: "success" });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    metric("billing_hub.apps.mutated", 1, { action: "delete", outcome: "error" });
    const msg =
      err instanceof Error ? err.message : "No se pudo eliminar la app.";
    const status = msg.includes("No se encontró")
      ? 404
      : msg.includes("Desactiva") || msg.includes("todavía tiene")
        ? 409
        : 500;
    return NextResponse.json({ error: msg }, { status });
  } finally {
    metric(
      "billing_hub.apps.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "delete", outcome }
    );
  }
}
