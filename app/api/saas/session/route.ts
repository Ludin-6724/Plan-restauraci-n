import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { getSaasSessionPayload } from "@/features/finance-saas/services/saas-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

    const displayName =
      typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name
        : typeof user.user_metadata?.name === "string"
          ? user.user_metadata.name
          : null;

    const payload = await getSaasSessionPayload({
      id: user.id,
      email: user.email,
      displayName,
    });

    outcome = "success";
    metric("finance_saas.session.loaded", 1, {
      role: payload.isOwner ? "owner" : "customer",
      outcome: "success",
    });
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (err) {
    metric("finance_saas.session.loaded", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo verificar el estado de suscripción.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "session", outcome }
    );
  }
}
