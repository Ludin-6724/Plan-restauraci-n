import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { getPublicMaintenanceStatusByToken } from "@/features/client-maintenance/services/maintenance-billing-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+([^\s]+)$/i.exec(auth.trim());
  return match?.[1] ?? null;
}

export async function GET(request: Request) {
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

    const status = await getPublicMaintenanceStatusByToken(token);
    if (!status) {
      outcome = "unauthorized";
      return NextResponse.json(
        { error: "Unauthorized." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    outcome = "success";
    metric("client_maintenance.public.status", 1, {
      status: status.status,
      outcome: "success",
    });

    return NextResponse.json(status, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    metric("client_maintenance.public.status", 1, { outcome: "error" });
    console.error(
      "[maintenance-public-status] error:",
      err instanceof Error ? err.message : "unknown"
    );
    return NextResponse.json(
      { error: "Could not load maintenance status." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  } finally {
    metric(
      "client_maintenance.public.duration_ms",
      Math.round(performance.now() - startedAt),
      { endpoint: "status", outcome }
    );
  }
}
