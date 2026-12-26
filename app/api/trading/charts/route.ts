import { randomUUID } from "node:crypto";
import { after, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { hasValidImageMagicBytes } from "@/lib/security/image-validation";
import { logAiUsageSafely } from "@/features/ai-agent/services/usage-service";
import type { ChartSlot } from "@/features/options-trading/types";
import { extractChartsBatchFromImages } from "@/features/options-trading/services/chart-vision-extractor";
import type { SupportedImageMediaType } from "@/features/options-trading/services/vision-extractor";
import { evaluateCardonaSetups } from "@/features/options-trading/engine/setup-engine";
import {
  persistChartAnalysis,
  uploadChartCapture,
} from "@/features/options-trading/services/chart-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set<SupportedImageMediaType>(["image/png", "image/jpeg", "image/webp"]);
const SLOT_FIELDS: Array<{ slot: ChartSlot; field: string; required: boolean }> = [
  { slot: "SIGNAL", field: "signal", required: true },
  { slot: "CONTEXT", field: "context", required: false },
  { slot: "MARKET", field: "market", required: false },
];

function readBool(value: FormDataEntryValue | null): boolean {
  return value === "true" || value === "1" || value === "on";
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const sb = await createClient();
    const {
      data: { user },
      error: authError,
    } = await sb.auth.getUser();
    if (authError || !user) {
      outcome = "unauthorized";
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      outcome = "bad_request";
      return NextResponse.json({ error: "Envía los gráficos como multipart/form-data." }, { status: 400 });
    }

    const form = await request.formData();
    const uploads: Array<{ slot: ChartSlot; buffer: Buffer; mediaType: SupportedImageMediaType }> = [];

    for (const { slot, field, required } of SLOT_FIELDS) {
      const file = form.get(field);
      if (!(file instanceof File) || file.size === 0) {
        if (required) {
          outcome = "bad_request";
          return NextResponse.json(
            { error: "Falta el gráfico de señal (la hora del ticker) en el campo 'signal'." },
            { status: 400 }
          );
        }
        continue;
      }
      if (!ALLOWED_MIME.has(file.type as SupportedImageMediaType)) {
        outcome = "bad_request";
        return NextResponse.json({ error: "Formato no soportado. Usa PNG, JPEG o WEBP." }, { status: 400 });
      }
      if (file.size > MAX_IMAGE_BYTES) {
        outcome = "bad_request";
        return NextResponse.json({ error: "Cada imagen debe pesar menos de 5 MB." }, { status: 400 });
      }
      const mediaType = file.type as SupportedImageMediaType;
      const buffer = Buffer.from(await file.arrayBuffer());
      if (!hasValidImageMagicBytes(buffer, mediaType)) {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "El archivo no corresponde a una imagen PNG, JPEG o WEBP válida." },
          { status: 400 }
        );
      }
      uploads.push({
        slot,
        buffer,
        mediaType,
      });
    }

    const userInputs = {
      signalCandleClosed: readBool(form.get("signalCandleClosed")),
      eventWithinOptionLife: readBool(form.get("eventWithinOptionLife")),
    };

    const chartAnalysisId = randomUUID();
    const visionStartedAt = performance.now();

    // Upload images to private storage in parallel, and read ALL charts in 1 single multimodal AI call
    const [images, batchVision] = await Promise.all([
      Promise.all(
        uploads.map((u) =>
          uploadChartCapture({
            userId: user.id,
            chartAnalysisId,
            slot: u.slot,
            imageBuffer: u.buffer,
            mediaType: u.mediaType,
          })
        )
      ),
      extractChartsBatchFromImages({
        items: uploads.map((u) => ({
          slot: u.slot,
          imageBuffer: u.buffer,
          mediaType: u.mediaType,
        })),
        userId: user.id,
      }),
    ]);

    metric("options.chart_vision.duration_ms", Math.round(performance.now() - visionStartedAt), {
      charts: String(uploads.length),
    });

    if (batchVision.usedFallbackModel) {
      metric("options.chart_vision.fallback_used", 1, { model: batchVision.modelUsed });
    }
    if (batchVision.usage) {
      const usage = batchVision.usage;
      const uid = user.id;
      after(async () => {
        await logAiUsageSafely({
          userId: uid,
          status: "ok",
          featureSource: "options_chain_ocr",
          conversationAction: "OPTIONS_CHART_VISION",
          operationsCount: 1,
          usage,
          hasImage: true,
        });
      });
    }

    const factsAi = batchVision.bySlot.map((r) => r.facts);
    const setupAnalysis = evaluateCardonaSetups({ facts: factsAi, inputs: userInputs });

    const record = await persistChartAnalysis({
      chartAnalysisId,
      userId: user.id,
      images,
      visionModels: batchVision.bySlot.map((r) => ({
        slot: r.slot,
        model: batchVision.modelUsed,
        used_fallback: batchVision.usedFallbackModel,
      })),
      factsAi,
      userInputs,
      setupAnalysis,
    });

    outcome = "success";
    metric("options.chart_analysis.completed", 1, {
      outcome,
      grade: setupAnalysis.best?.grade ?? "NO_SETUP",
    });

    return NextResponse.json(
      {
        chartAnalysis: record,
        auditIssues: Object.fromEntries(batchVision.bySlot.map((r) => [r.slot, r.auditIssues])),
      },
      { status: 201 }
    );
  } catch (err) {
    metric("options.chart_analysis.completed", 1, { outcome: "error" });
    const message = err instanceof Error ? err.message : "Error analizando el gráfico.";
    return NextResponse.json({ error: message }, { status: 422 });
  } finally {
    metric("options.chart_analysis.duration_ms", Math.round(performance.now() - startedAt), { outcome });
  }
}
