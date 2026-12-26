import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import { reviewPaymentProofAsOwner } from "@/features/finance-saas/services/saas-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const reviewSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  toAccountId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(500).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = performance.now();
  let outcome = "error";
  let decisionTag = "unknown";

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
    if (!uuidSchema.safeParse(id).success) {
      outcome = "bad_request";
      return NextResponse.json({ error: "ID de comprobante inválido." }, { status: 400 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = reviewSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Parámetros de revisión inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    decisionTag = parsed.data.decision;
    const result = await reviewPaymentProofAsOwner({
      ownerUserId: user.id,
      proofId: id,
      decision: parsed.data.decision,
      toAccountId: parsed.data.toAccountId ?? null,
      notes: parsed.data.notes,
    });

    outcome = "success";
    metric("finance_saas.proof.reviewed", 1, {
      decision: decisionTag,
      outcome: "success",
    });

    return NextResponse.json(result);
  } catch (err) {
    metric("finance_saas.proof.reviewed", 1, {
      decision: decisionTag,
      outcome: "error",
    });
    const msg =
      err instanceof Error ? err.message : "No se pudo revisar el comprobante.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("No se encontró") ? 404 : 400 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "review_proof", outcome }
    );
  }
}
