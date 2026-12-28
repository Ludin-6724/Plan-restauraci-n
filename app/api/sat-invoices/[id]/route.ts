import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import { resolveSafeRequestOrigin } from "@/lib/security/origins";
import {
  deleteSatInvoiceForOwner,
  markSatInvoiceWhatsAppDeliveredForOwner,
  sendSatInvoiceByEmailForOwner,
} from "@/features/sat-invoices/services/sat-invoices-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const actionSchema = z.object({
  action: z.enum(["send_email", "mark_whatsapp_sent"]),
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

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = performance.now();
  let outcome = "error";
  let actionTag = "unknown";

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
        { error: "ID de factura inválido." },
        { status: 400 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = actionSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json({ error: "Acción inválida." }, { status: 400 });
    }

    actionTag = parsed.data.action;
    const origin = resolveSafeRequestOrigin(request);

    const invoice =
      actionTag === "send_email"
        ? await sendSatInvoiceByEmailForOwner(auth.user.id, id, origin)
        : await markSatInvoiceWhatsAppDeliveredForOwner(auth.user.id, id, origin);

    outcome = "success";
    metric("sat_invoices.delivered", 1, {
      channel: actionTag === "send_email" ? "email" : "whatsapp",
      outcome: "success",
    });

    return NextResponse.json(
      { invoice },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    metric("sat_invoices.delivered", 1, {
      channel: actionTag,
      outcome: "error",
    });
    const msg =
      err instanceof Error ? err.message : "No se pudo completar el envío.";
    const status = msg.includes("No se encontró")
      ? 404
      : msg.includes("correo") || msg.includes("SMTP")
        ? 400
        : 500;
    return NextResponse.json({ error: msg }, { status });
  } finally {
    metric(
      "sat_invoices.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: actionTag, outcome }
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
      return NextResponse.json(
        { error: "ID de factura inválido." },
        { status: 400 }
      );
    }

    const result = await deleteSatInvoiceForOwner(auth.user.id, id);
    outcome = "success";
    metric("sat_invoices.mutated", 1, { action: "delete", outcome: "success" });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    metric("sat_invoices.mutated", 1, { action: "delete", outcome: "error" });
    const msg =
      err instanceof Error ? err.message : "No se pudo eliminar la factura.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("No se encontró") ? 404 : 500 }
    );
  } finally {
    metric(
      "sat_invoices.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "delete", outcome }
    );
  }
}
