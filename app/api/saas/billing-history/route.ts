import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { listCustomerBillingHistory } from "@/features/finance-saas/services/saas-service";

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

    const records = await listCustomerBillingHistory(user.id);
    outcome = "success";
    metric("finance_saas.billing_history.loaded", 1, { outcome: "success" });
    return NextResponse.json({ records });
  } catch (err) {
    metric("finance_saas.billing_history.loaded", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo cargar tu historial de facturación.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "customer_billing_history", outcome }
    );
  }
}
