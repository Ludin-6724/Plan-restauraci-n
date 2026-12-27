import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { isRecurrenteConfigured } from "@/features/finance-saas/services/recurrente-client";
import { startCustomerCardUpdate } from "@/features/finance-saas/services/saas-service";
import { resolveAppSurface, resolveFinanceOrigin } from "@/lib/pwa/app-surface";
import { resolveSafeRequestOrigin } from "@/lib/security/origins";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Card update return URLs must always land on Colibrí Finanzas (same host when already there). */
function resolveOrigin(request: Request): string {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (resolveAppSurface(host) === "finanzas") {
    return resolveSafeRequestOrigin(request, resolveFinanceOrigin());
  }
  return resolveFinanceOrigin();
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

    if (!isRecurrenteConfigured()) {
      outcome = "not_configured";
      return NextResponse.json(
        { error: "La actualización de tarjeta no está disponible en este momento." },
        { status: 503 }
      );
    }

    const res = await startCustomerCardUpdate({
      userId: user.id,
      origin: resolveOrigin(request),
    });

    outcome = "success";
    metric("finance_saas.subscription.card_update_started", 1, {
      outcome: "success",
    });

    return NextResponse.json(res);
  } catch (err) {
    metric("finance_saas.subscription.card_update_started", 1, {
      outcome: "error",
    });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo iniciar la actualización de tarjeta.",
      },
      { status: 400 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "update_card", outcome }
    );
  }
}
