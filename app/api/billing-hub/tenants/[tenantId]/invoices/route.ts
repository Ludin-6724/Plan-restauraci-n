import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { resolveSafeRequestOrigin } from "@/lib/security/origins";
import { findActiveExternalBillingAppByKey } from "@/features/client-maintenance/services/billing-hub-service";
import { listPublicTenantInvoicesForApp } from "@/features/sat-invoices/services/sat-invoices-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function extractBearerKey(request: Request): string | null {
  const auth = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+([^\s]+)$/i.exec(auth.trim());
  return match?.[1] ?? null;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ tenantId: string }> }
) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const key = extractBearerKey(request);
    if (!key) {
      outcome = "unauthorized";
      return NextResponse.json(
        { error: "Unauthorized." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const app = await findActiveExternalBillingAppByKey(key);
    if (!app) {
      outcome = "unauthorized";
      return NextResponse.json(
        { error: "Unauthorized." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { tenantId } = await context.params;
    const cleanTenantId = decodeURIComponent(tenantId || "").trim();
    if (!cleanTenantId || cleanTenantId.length > 120) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Invalid tenant ID." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const origin = resolveSafeRequestOrigin(request);
    const invoices = await listPublicTenantInvoicesForApp(
      app,
      cleanTenantId,
      origin
    );
    outcome = "success";
    metric("billing_hub.tenants.invoices", 1, {
      app: app.slug,
      outcome: "success",
    });

    return NextResponse.json(
      { invoices },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    metric("billing_hub.tenants.invoices", 1, { outcome: "error" });
    console.error(
      "[billing-hub-invoices] error:",
      err instanceof Error ? err.message : "unknown"
    );
    return NextResponse.json(
      { error: "Could not load tenant invoices." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  } finally {
    metric(
      "billing_hub.duration_ms",
      Math.round(performance.now() - startedAt),
      { endpoint: "invoices", outcome }
    );
  }
}
