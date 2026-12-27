import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import { attachOrSyncInvoiceAsOwner } from "@/features/finance-saas/services/saas-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const invoiceSchema = z.object({
  source: z.enum(["card", "transfer"]),
  recordId: z.string().uuid(),
  taxInvoiceUrl: z.string().max(500).optional(),
  syncFromRecurrente: z.boolean().optional(),
});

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
    if (!isBosqueOwnerEmail(user.email)) {
      outcome = "forbidden";
      return NextResponse.json(
        { error: "Acceso restringido al propietario." },
        { status: 403 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = invoiceSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos inválidos para factura." },
        { status: 400 }
      );
    }

    const result = await attachOrSyncInvoiceAsOwner(parsed.data);
    outcome = "success";
    metric("finance_saas.admin.invoice_updated", 1, {
      source: parsed.data.source,
      mode: parsed.data.syncFromRecurrente ? "sync" : "manual",
      outcome: "success",
    });
    return NextResponse.json(result);
  } catch (err) {
    metric("finance_saas.admin.invoice_updated", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo actualizar la factura.",
      },
      { status: 400 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "admin_invoice", outcome }
    );
  }
}
