import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { cancelCustomerAutoRenew } from "@/features/finance-saas/services/saas-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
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

    const result = await cancelCustomerAutoRenew(user.id);
    outcome = "success";
    metric("finance_saas.subscription.cancelled", 1, { outcome: "success" });

    return NextResponse.json({
      subscription: result.subscription,
      accessUntilYmd: result.accessUntilYmd,
      message: result.accessUntilYmd
        ? `Renovación automática cancelada. Conservas acceso completo hasta el ${result.accessUntilYmd}.`
        : "Renovación automática cancelada. No se realizarán nuevos cobros.",
    });
  } catch (err) {
    metric("finance_saas.subscription.cancelled", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo cancelar la renovación automática.",
      },
      { status: 400 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "cancel_subscription", outcome }
    );
  }
}
