import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  createCustomTradeReminder,
  deleteUserAlert,
  DisciplineGateError,
  listUserAlerts,
  updateUserAlertStatus,
} from "@/features/options-trading/services/trading-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreateAlertSchema = z.object({
  tradeId: z.string().uuid(),
  scheduledFor: z.string().datetime(),
  title: z.string().min(2).max(160),
  body: z.string().max(500).optional(),
});

const PatchAlertSchema = z.object({
  alertId: z.string().uuid(),
  status: z.enum(["ACKNOWLEDGED", "DISMISSED"]),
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

    const alerts = await listUserAlerts(user.id);
    return NextResponse.json({ alerts });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error cargando alertas.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => ({}));
    const parsed = CreateAlertSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Datos inválidos para crear el recordatorio.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const alert = await createCustomTradeReminder({
      userId: user.id,
      tradeId: parsed.data.tradeId,
      scheduledForIso: parsed.data.scheduledFor,
      title: parsed.data.title,
      body: parsed.data.body,
    });

    metric("options.alert.created", 1, { type: "CUSTOM_REMINDER", outcome: "success" });
    return NextResponse.json({ alert }, { status: 201 });
  } catch (err) {
    if (err instanceof DisciplineGateError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "No se pudo crear el recordatorio.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => ({}));
    const parsed = PatchAlertSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos de alerta inválidos." }, { status: 400 });
    }

    await updateUserAlertStatus({
      userId: user.id,
      alertId: parsed.data.alertId,
      status: parsed.data.status,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "No se pudo actualizar la alerta.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const alertId = searchParams.get("alertId") ?? "";
    if (!z.string().uuid().safeParse(alertId).success) {
      return NextResponse.json({ error: "alertId inválido." }, { status: 400 });
    }

    await deleteUserAlert({ userId: user.id, alertId });
    metric("options.alert.deleted", 1, { outcome: "success" });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "No se pudo eliminar el recordatorio.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
