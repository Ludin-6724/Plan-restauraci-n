import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import {
  ensureTenantForApp,
  findActiveExternalBillingAppByKey,
} from "@/features/client-maintenance/services/billing-hub-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ensureBodySchema = z.object({
  external_tenant_id: z.string().trim().min(1).max(120),
  client_name: z.string().trim().min(1).max(120),
  client_email: z.string().trim().email().max(254).optional().or(z.literal("")),
  start_trial: z.boolean().optional(),
});

function extractBearerKey(request: Request): string | null {
  const auth = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+([^\s]+)$/i.exec(auth.trim());
  return match?.[1] ?? null;
}

export async function POST(request: Request) {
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

    const rawBody = await request.json().catch(() => null);
    const parsed = ensureBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Invalid tenant payload.", issues: parsed.error.issues },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const result = await ensureTenantForApp(app, parsed.data);
    outcome = result.created ? "created" : "existing";
    metric("billing_hub.tenants.ensure", 1, {
      app: app.slug,
      outcome,
    });

    return NextResponse.json(
      {
        created: result.created,
        tenant: result.status,
      },
      {
        status: result.created ? 201 : 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (err) {
    metric("billing_hub.tenants.ensure", 1, { outcome: "error" });
    console.error(
      "[billing-hub-ensure] error:",
      err instanceof Error ? err.message : "unknown"
    );
    return NextResponse.json(
      { error: "Could not provision tenant." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  } finally {
    metric(
      "billing_hub.duration_ms",
      Math.round(performance.now() - startedAt),
      { endpoint: "ensure", outcome }
    );
  }
}
