import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import {
  deleteSuspendedSubscriberAsOwner,
  manageSubscriberAsOwner,
} from "@/features/finance-saas/services/saas-service";
import { FINANCE_SAAS_PLAN_CODES } from "@/features/finance-saas/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const manageSchema = z.object({
  action: z.enum([
    "grant_days",
    "grant_courtesy",
    "extend_trial",
    "suspend",
    "reactivate",
    "cancel_auto_renew",
    "update_details",
  ]),
  days: z.number().int().min(1).max(365).optional(),
  recordIncome: z.boolean().optional(),
  isInvoiced: z.boolean().optional(),
  amountGtq: z.number().positive().max(100_000).optional(),
  toAccountId: z.string().uuid().nullable().optional(),
  priceGtq: z.number().min(0).max(10_000).optional(),
  planCode: z.enum(FINANCE_SAAS_PLAN_CODES).optional(),
  adminNotes: z.string().max(600).optional(),
  customerPhone: z.string().max(32).optional(),
  customerNit: z.string().max(32).optional(),
  currentPeriodEnd: z.string().max(40).nullable().optional(),
  trialEndsAt: z.string().max(40).nullable().optional(),
  monthlyChatLimit: z.number().int().min(0).max(5000).optional(),
  monthlyOcrLimit: z.number().int().min(0).max(1000).optional(),
  monthlyCoachLimit: z.number().int().min(0).max(500).optional(),
  monthlyAiBudgetGtq: z.number().min(0.5).max(500).nullable().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ userId: string }> }
) {
  const startedAt = performance.now();
  let outcome = "error";
  let actionTag = "unknown";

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

    const { userId } = await context.params;
    if (!uuidSchema.safeParse(userId).success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "ID de cliente inválido." },
        { status: 400 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = manageSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Parámetros de gestión inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    actionTag = parsed.data.action;
    const result = await manageSubscriberAsOwner({
      ownerUserId: user.id,
      targetUserId: userId,
      action: parsed.data.action,
      days: parsed.data.days,
      recordIncome: parsed.data.recordIncome,
      isInvoiced: parsed.data.isInvoiced,
      amountGtq: parsed.data.amountGtq,
      toAccountId: parsed.data.toAccountId ?? null,
      priceGtq: parsed.data.priceGtq,
      planCode: parsed.data.planCode,
      adminNotes: parsed.data.adminNotes,
      customerPhone: parsed.data.customerPhone,
      customerNit: parsed.data.customerNit,
      currentPeriodEnd: parsed.data.currentPeriodEnd,
      trialEndsAt: parsed.data.trialEndsAt,
      monthlyChatLimit: parsed.data.monthlyChatLimit,
      monthlyOcrLimit: parsed.data.monthlyOcrLimit,
      monthlyCoachLimit: parsed.data.monthlyCoachLimit,
      monthlyAiBudgetGtq: parsed.data.monthlyAiBudgetGtq,
    });

    outcome = "success";
    metric("finance_saas.admin.subscriber_managed", 1, {
      action: actionTag,
      outcome: "success",
    });

    return NextResponse.json(result);
  } catch (err) {
    metric("finance_saas.admin.subscriber_managed", 1, {
      action: actionTag,
      outcome: "error",
    });
    const msg =
      err instanceof Error
        ? err.message
        : "No se pudo actualizar el suscriptor.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("No se encontró") ? 404 : 400 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: `admin_${actionTag}`, outcome }
    );
  }
}

const deleteSchema = z
  .object({
    confirmEmail: z.string().max(254).optional(),
  })
  .optional();

export async function DELETE(
  request: Request,
  context: { params: Promise<{ userId: string }> }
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

    const { userId } = await context.params;
    if (!uuidSchema.safeParse(userId).success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "ID de cliente inválido." },
        { status: 400 }
      );
    }

    const rawBody = await request.json().catch(() => undefined);
    const parsed = deleteSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Parámetros de eliminación inválidos." },
        { status: 400 }
      );
    }

    const result = await deleteSuspendedSubscriberAsOwner({
      ownerUserId: user.id,
      targetUserId: userId,
      confirmEmail: parsed.data?.confirmEmail,
    });

    outcome = "success";
    metric("finance_saas.admin.subscriber_deleted", 1, { outcome: "success" });
    return NextResponse.json(result);
  } catch (err) {
    metric("finance_saas.admin.subscriber_deleted", 1, { outcome: "error" });
    const msg =
      err instanceof Error
        ? err.message
        : "No se pudo eliminar el suscriptor.";
    const status = msg.includes("No se encontró")
      ? 404
      : msg.includes("Solo se pueden eliminar") ||
          msg.includes("cobro automático") ||
          msg.includes("boletas de transferencia pendientes")
        ? 409
        : 400;
    return NextResponse.json({ error: msg }, { status });
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "admin_delete_suspended", outcome }
    );
  }
}
