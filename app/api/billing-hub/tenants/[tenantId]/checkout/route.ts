import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import {
  createTenantCheckoutForApp,
  findActiveExternalBillingAppByKey,
} from "@/features/client-maintenance/services/billing-hub-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const checkoutSchema = z.object({
  success_url: z.string().trim().min(8).max(500),
  cancel_url: z.string().trim().min(8).max(500),
  client_name: z.string().trim().min(1).max(120).optional(),
  client_email: z.string().trim().email().max(254).optional().or(z.literal("")),
});

function extractBearerKey(request: Request): string | null {
  const auth = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+([^\s]+)$/i.exec(auth.trim());
  return match?.[1] ?? null;
}

export async function POST(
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

    const rawBody = await request.json().catch(() => null);
    const parsed = checkoutSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Invalid checkout request.", issues: parsed.error.issues },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const result = await createTenantCheckoutForApp(app, cleanTenantId, {
      successUrl: parsed.data.success_url,
      cancelUrl: parsed.data.cancel_url,
      clientName: parsed.data.client_name,
      clientEmail: parsed.data.client_email,
    });

    if (!result.ok) {
      outcome =
        result.status === 404
          ? "not_found"
          : result.status === 409
            ? "conflict"
            : "bad_request";
      metric("billing_hub.tenants.checkout", 1, { app: app.slug, outcome });
      return NextResponse.json(
        { error: result.error },
        { status: result.status, headers: { "Cache-Control": "no-store" } }
      );
    }

    outcome = "success";
    metric("billing_hub.tenants.checkout", 1, {
      app: app.slug,
      outcome: "success",
    });

    return NextResponse.json(
      {
        checkout_url: result.checkoutUrl,
        checkout_id: result.checkoutId,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    metric("billing_hub.tenants.checkout", 1, { outcome: "error" });
    console.error(
      "[billing-hub-checkout] error:",
      err instanceof Error ? err.message : "unknown"
    );
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not create tenant checkout.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  } finally {
    metric(
      "billing_hub.duration_ms",
      Math.round(performance.now() - startedAt),
      { endpoint: "checkout", outcome }
    );
  }
}
