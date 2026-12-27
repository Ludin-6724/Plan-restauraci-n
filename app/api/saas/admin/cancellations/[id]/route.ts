import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import { updateCancellationFollowupAsOwner } from "@/features/finance-saas/services/saas-service";
import { updateCancellationFollowupSchema } from "@/features/finance-saas/utils/cancellation-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id } = await context.params;
    if (!id || !UUID_RE.test(id)) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "ID de registro inválido." },
        { status: 400 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = updateCancellationFollowupSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos de seguimiento inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await updateCancellationFollowupAsOwner({
      feedbackId: id,
      status: parsed.data.status,
      note: parsed.data.note,
    });

    outcome = "success";
    metric("finance_saas.admin.followup_updated", 1, {
      outcome: "success",
      status: parsed.data.status,
    });

    return NextResponse.json(result);
  } catch (err) {
    metric("finance_saas.admin.followup_updated", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo actualizar el seguimiento.",
      },
      { status: 400 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "admin_followup_update", outcome }
    );
  }
}
