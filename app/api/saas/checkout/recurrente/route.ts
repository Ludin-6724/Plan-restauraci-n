import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import {
  ensureCustomerSubscriptionAndLead,
  getSaasBankTransferDetails,
} from "@/features/finance-saas/services/saas-service";
import {
  createRecurrenteSubscriptionCheckout,
  isRecurrenteConfigured,
} from "@/features/finance-saas/services/recurrente-client";
import { resolveAppSurface, resolveFinanceOrigin } from "@/lib/pwa/app-surface";
import { resolveSafeRequestOrigin } from "@/lib/security/origins";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Payment return URLs must always land on Colibrí Finanzas (same host when already there). */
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
        {
          error:
            "El cobro automático con tarjeta aún no está habilitado. Puedes activar tu plan al instante por transferencia bancaria local (0% comisión).",
        },
        { status: 503 }
      );
    }

    const displayName =
      typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name
        : typeof user.user_metadata?.name === "string"
          ? user.user_metadata.name
          : user.email?.split("@")[0] || "Cliente Colibrí";

    const [sub, bankDetails] = await Promise.all([
      ensureCustomerSubscriptionAndLead({
        id: user.id,
        email: user.email,
        displayName,
      }),
      getSaasBankTransferDetails(),
    ]);

    const amountGtq =
      bankDetails.cardPriceGtq && bankDetails.cardPriceGtq > 0
        ? bankDetails.cardPriceGtq
        : sub.price_gtq || bankDetails.founderPriceGtq;

    const origin = resolveOrigin(request);
    const checkout = await createRecurrenteSubscriptionCheckout({
      userId: user.id,
      customerEmail: (user.email ?? sub.customer_email ?? "").trim(),
      customerName: sub.customer_name || displayName,
      amountGtq,
      successUrl: `${origin}/pago/exito`,
      cancelUrl: `${origin}/pago/cancelado`,
    });

    outcome = "success";
    metric("finance_saas.checkout.created", 1, {
      provider: "recurrente",
      outcome: "success",
    });

    return NextResponse.json({
      checkoutId: checkout.checkoutId,
      checkoutUrl: checkout.checkoutUrl,
      amountGtq,
    });
  } catch (err) {
    metric("finance_saas.checkout.created", 1, {
      provider: "recurrente",
      outcome: "error",
    });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo iniciar el pago con tarjeta.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "recurrente_checkout", outcome }
    );
  }
}
