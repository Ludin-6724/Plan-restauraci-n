import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  listUserAlerts,
  updateUserAlertStatus,
} from "@/features/options-trading/services/trading-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
