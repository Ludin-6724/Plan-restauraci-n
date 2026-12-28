import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import {
  parseRecurrenteWebhookPayload,
  verifyRecurrenteWebhookSignature,
} from "@/features/finance-saas/services/recurrente-client";
import { processRecurrenteWebhookEvent } from "@/features/finance-saas/services/saas-service";
import {
  isMaintenanceRoutedEvent,
  processMaintenanceWebhookEvent,
} from "@/features/client-maintenance/services/maintenance-billing-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const startedAt = performance.now();
  let outcome = "error";
  let eventKind = "unknown";

  try {
    const secret = (process.env.RECURRENTE_WEBHOOK_SECRET ?? "").trim();
    if (!secret) {
      outcome = "not_configured";
      return NextResponse.json(
        { error: "Webhook secret not configured." },
        { status: 503 }
      );
    }

    const rawBody = await request.text();
    const svixId = request.headers.get("svix-id");
    const svixTimestamp = request.headers.get("svix-timestamp");
    const svixSignature = request.headers.get("svix-signature");

    const verification = verifyRecurrenteWebhookSignature({
      rawBody,
      svixId,
      svixTimestamp,
      svixSignature,
      secret,
    });

    if (!verification.valid) {
      outcome = "invalid_signature";
      metric("finance_saas.webhook.received", 1, {
        provider: "recurrente",
        outcome: verification.reason ?? "invalid_signature",
      });
      return NextResponse.json(
        { error: "Invalid webhook signature." },
        { status: 400 }
      );
    }

    let parsedJson: Record<string, unknown>;
    try {
      const obj = JSON.parse(rawBody);
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
        throw new Error("invalid json object");
      }
      parsedJson = obj as Record<string, unknown>;
    } catch {
      outcome = "bad_json";
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const parsedEvent = parseRecurrenteWebhookPayload(
      parsedJson,
      svixId || `recurrente-${Date.now()}`
    );
    eventKind = parsedEvent.normalizedKind;

    if (await isMaintenanceRoutedEvent(parsedEvent)) {
      const maintResult = await processMaintenanceWebhookEvent(parsedEvent);
      outcome = maintResult.deduplicated
        ? "deduplicated"
        : maintResult.handled
          ? "processed"
          : "ignored";

      metric("finance_saas.webhook.received", 1, {
        provider: "recurrente",
        kind: "client_maintenance",
        outcome,
      });
      metric("client_maintenance.webhook.received", 1, {
        kind: eventKind,
        outcome,
      });

      return NextResponse.json({
        ok: true,
        scope: "client_maintenance",
        deduplicated: maintResult.deduplicated,
        handled: maintResult.handled,
        reason: maintResult.reason,
      });
    }

    const result = await processRecurrenteWebhookEvent(parsedEvent);
    outcome = result.deduplicated
      ? "deduplicated"
      : result.handled
        ? "processed"
        : "ignored";

    metric("finance_saas.webhook.received", 1, {
      provider: "recurrente",
      kind: eventKind,
      outcome,
    });

    return NextResponse.json({
      ok: true,
      deduplicated: result.deduplicated,
      handled: result.handled,
    });
  } catch (err) {
    metric("finance_saas.webhook.received", 1, {
      provider: "recurrente",
      kind: eventKind,
      outcome: "error",
    });
    console.error(
      "[recurrente-webhook] processing error:",
      err instanceof Error ? err.message : "unknown"
    );
    return NextResponse.json(
      { error: "Webhook processing failed." },
      { status: 500 }
    );
  } finally {
    metric(
      "finance_saas.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "recurrente_webhook", outcome }
    );
  }
}
