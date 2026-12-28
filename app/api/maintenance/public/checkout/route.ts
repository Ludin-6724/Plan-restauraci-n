import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createPublicMaintenanceCheckoutByToken } from "@/features/client-maintenance/services/maintenance-billing-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const checkoutBodySchema = z.object({
  success_url: z.string().trim().min(8).max(500),
  cancel_url: z.string().trim().min(8).max(500),
});

function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+([^\s]+)$/i.exec(auth.trim());
  return match?.[1] ?? null;
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const token = extractBearerToken(request);
    if (!token) {
      outcome = "unauthorized";
      return NextResponse.json(
        { error: "Unauthorized." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = checkoutBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Invalid checkout URLs.", issues: parsed.error.issues },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const result = await createPublicMaintenanceCheckoutByToken(token, {
      successUrl: parsed.data.success_url,
      cancelUrl: parsed.data.cancel_url,
    });

    if (!result.ok) {
      outcome =
        result.status === 401
          ? "unauthorized"
          : result.status === 409
            ? "conflict"
            : "bad_request";
      metric("client_maintenance.public.checkout", 1, { outcome });
      return NextResponse.json(
        { error: result.error },
        { status: result.status, headers: { "Cache-Control": "no-store" } }
      );
    }

    outcome = "success";
    metric("client_maintenance.public.checkout", 1, { outcome: "success" });

    return NextResponse.json(
      {
        checkout_url: result.checkoutUrl,
        checkout_id: result.checkoutId,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    metric("client_maintenance.public.checkout", 1, { outcome: "error" });
    console.error(
      "[maintenance-public-checkout] error:",
      err instanceof Error ? err.message : "unknown"
    );
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not create maintenance checkout.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  } finally {
    metric(
      "client_maintenance.public.duration_ms",
      Math.round(performance.now() - startedAt),
      { endpoint: "checkout", outcome }
    );
  }
}
