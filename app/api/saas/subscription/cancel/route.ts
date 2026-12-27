import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { cancelCustomerAutoRenew } from "@/features/finance-saas/services/saas-service";
import { cancelSubscriptionBodySchema } from "@/features/finance-saas/utils/cancellation-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

    // Preserve backward compatibility with empty POST bodies while validating optional feedback
    const rawText = await request.text().catch(() => "");
    let rawJson: unknown = {};
    if (rawText.trim().length > 0) {
      try {
        rawJson = JSON.parse(rawText);
      } catch {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "Cuerpo JSON inválido." },
          { status: 400 }
        );
      }
    }

    const parsed = cancelSubscriptionBodySchema.safeParse(rawJson);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos de cancelación inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await cancelCustomerAutoRenew(user.id, parsed.data);
    outcome = "success";
    metric("finance_saas.subscription.cancelled", 1, {
      outcome: "success",
      reason: parsed.data.reasonCode,
    });

    return NextResponse.json({
      subscription: result.subscription,
      accessUntilYmd: result.accessUntilYmd,
      feedbackId: result.feedbackId,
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
