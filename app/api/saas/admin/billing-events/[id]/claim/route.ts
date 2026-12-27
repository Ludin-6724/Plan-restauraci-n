import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import { claimUnclaimedEventAsOwner } from "@/features/finance-saas/services/saas-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const claimSchema = z.object({
  targetUserId: z.string().uuid(),
  toAccountId: z.string().uuid().nullable().optional(),
});

export async function POST(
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
    if (!uuidSchema.safeParse(id).success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "ID de evento inválido." },
        { status: 400 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = claimSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Selecciona un cliente válido para vincular el pago." },
        { status: 400 }
      );
    }

    const result = await claimUnclaimedEventAsOwner({
      ownerUserId: user.id,
      billingEventId: id,
      targetUserId: parsed.data.targetUserId,
      toAccountId: parsed.data.toAccountId ?? null,
    });

    outcome = "success";
    metric("finance_saas.admin.unclaimed_claimed", 1, { outcome: "success" });
    return NextResponse.json(result);
  } catch (err) {
    metric("finance_saas.admin.unclaimed_claimed", 1, { outcome: "error" });
    const msg =
      err instanceof Error ? err.message : "No se pudo vincular el pago.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("ya fue asignado") ? 409 : 400 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "admin_claim_unclaimed", outcome }
    );
  }
}
