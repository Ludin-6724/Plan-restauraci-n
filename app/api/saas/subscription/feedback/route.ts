import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { submitCustomerExitFeedback } from "@/features/finance-saas/services/saas-service";
import { exitFeedbackBodySchema } from "@/features/finance-saas/utils/cancellation-schema";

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

    const rawBody = await request.json().catch(() => null);
    const parsed = exitFeedbackBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        {
          error: "Selecciona un motivo principal para enviar tu comentario.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const { feedback } = await submitCustomerExitFeedback({
      userId: user.id,
      reasonCode: parsed.data.reasonCode as Exclude<
        typeof parsed.data.reasonCode,
        "skipped"
      >,
      reasonDetail: parsed.data.reasonDetail,
      wouldReturn: parsed.data.wouldReturn,
    });

    outcome = "success";
    metric("finance_saas.exit_feedback.submitted", 1, {
      outcome: "success",
      reason: parsed.data.reasonCode,
    });

    return NextResponse.json({
      feedbackId: feedback.id,
      message:
        "¡Gracias por tu sinceridad! Tu opinión nos ayuda muchísimo a mejorar Colibrí Finanzas.",
    });
  } catch (err) {
    metric("finance_saas.exit_feedback.submitted", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo guardar tu comentario.",
      },
      { status: 400 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "exit_feedback", outcome }
    );
  }
}
