import { randomUUID } from "node:crypto";
import { after, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  hasValidImageMagicBytes,
  parseAndValidateImageDataUrl,
} from "@/lib/security/image-validation";
import { logAiUsageSafely } from "@/features/ai-agent/services/usage-service";
import { evaluateOptionsChain } from "@/features/options-trading/engine/quant-engine";
import {
  extractOptionsChainFromImage,
  type SupportedImageMediaType,
} from "@/features/options-trading/services/vision-extractor";
import {
  createCaptureSignedUrl,
  getOrInitRiskConfig,
  persistChainAnalysis,
  uploadOptionChainCapture,
} from "@/features/options-trading/services/trading-repository";
import { getChartAnalysisForUser } from "@/features/options-trading/services/chart-repository";
import { buildCombinedVerdict } from "@/features/options-trading/engine/combined-verdict";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIME_SET = new Set<SupportedImageMediaType>([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

const RequestMetaSchema = z.object({
  direction: z.enum(["BULLISH", "BEARISH"]),
  horizon: z.enum(["INTRADAY", "SHORT", "SWING"]),
  chartAnalysisId: z.string().uuid().nullable(),
});

function parseBase64DataUrl(dataUrl: string): {
  buffer: Buffer;
  mediaType: SupportedImageMediaType;
} | null {
  const validated = parseAndValidateImageDataUrl(dataUrl, MAX_IMAGE_BYTES);
  if (!validated) return null;
  return { buffer: validated.buffer, mediaType: validated.mimeType };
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
    let directionRaw: unknown;
    let horizonRaw: unknown;
    let chartAnalysisIdRaw: unknown = null;
    let imageBuffer: Buffer | null = null;
    let mediaType: SupportedImageMediaType | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      directionRaw = form.get("direction");
      horizonRaw = form.get("horizon");
      chartAnalysisIdRaw = form.get("chartAnalysisId") || null;
      const file = form.get("image");
      if (!(file instanceof File)) {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "Adjunta una captura de cadena de opciones en el campo 'image'." },
          { status: 400 }
        );
      }
      if (!ALLOWED_MIME_SET.has(file.type as SupportedImageMediaType)) {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "Formato no soportado. Usa PNG, JPEG o WEBP." },
          { status: 400 }
        );
      }
      if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "La imagen debe pesar menos de 5 MB." },
          { status: 400 }
        );
      }
      mediaType = file.type as SupportedImageMediaType;
      imageBuffer = Buffer.from(await file.arrayBuffer());
      if (!hasValidImageMagicBytes(imageBuffer, mediaType)) {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "El archivo no corresponde a una imagen PNG, JPEG o WEBP válida." },
          { status: 400 }
        );
      }
    } else {
      const body = (await request.json().catch(() => ({}))) as {
        direction?: unknown;
        horizon?: unknown;
        imageDataUrl?: unknown;
        chartAnalysisId?: unknown;
      };
      directionRaw = body.direction;
      horizonRaw = body.horizon;
      chartAnalysisIdRaw = body.chartAnalysisId ?? null;
      if (typeof body.imageDataUrl !== "string") {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "Envía la captura mediante multipart/form-data o imageDataUrl base64." },
          { status: 400 }
        );
      }
      const decoded = parseBase64DataUrl(body.imageDataUrl);
      if (!decoded) {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "Imagen base64 inválida. Usa PNG, JPEG o WEBP." },
          { status: 400 }
        );
      }
      if (decoded.buffer.byteLength <= 0 || decoded.buffer.byteLength > MAX_IMAGE_BYTES) {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "La imagen debe pesar menos de 5 MB." },
          { status: 400 }
        );
      }
      imageBuffer = decoded.buffer;
      mediaType = decoded.mediaType;
    }

    const meta = RequestMetaSchema.safeParse({
      direction: directionRaw,
      horizon: horizonRaw,
      chartAnalysisId: chartAnalysisIdRaw,
    });
    if (!meta.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Selecciona una tesis (BULLISH/BEARISH) y horizonte (INTRADAY/SHORT/SWING) válidos." },
        { status: 400 }
      );
    }

    const analysisId = randomUUID();

    const [config, chartAnalysis] = await Promise.all([
      getOrInitRiskConfig(user.id),
      meta.data.chartAnalysisId
        ? getChartAnalysisForUser(user.id, meta.data.chartAnalysisId)
        : Promise.resolve(null),
    ]);
    if (meta.data.chartAnalysisId && !chartAnalysis) {
      outcome = "bad_request";
      return NextResponse.json({ error: "Análisis de gráfico no encontrado." }, { status: 404 });
    }
    const bestSetup = chartAnalysis?.setupAnalysis.best ?? null;
    const spreadBudgetUsd =
      config.max_risk_per_trade_usd * (bestSetup?.grade === "B" ? 0.5 : 1);

    // Run private storage upload and multimodal vision OCR in parallel
    const [uploadRes, visionRes] = await Promise.all([
      uploadOptionChainCapture({
        userId: user.id,
        analysisId,
        imageBuffer,
        mediaType,
      }),
      extractOptionsChainFromImage({
        imageBuffer,
        mediaType,
        userId: user.id,
      }),
    ]);

    if (visionRes.usedFallbackModel) {
      metric("options.vision.fallback_used", 1, { model: visionRes.modelUsed });
    }

    if (visionRes.usage) {
      const uid = user.id;
      const usageMeta = visionRes.usage;
      after(async () => {
        await logAiUsageSafely({
          userId: uid,
          status: "ok",
          featureSource: "options_chain_ocr",
          conversationAction: "OPTIONS_CHAIN_OCR",
          operationsCount: 1,
          usage: usageMeta,
          hasImage: true,
        });
      });
    }

    // Strict separation: deterministic TypeScript quantitative engine runs ONLY on validated JSON
    const evaluation = evaluateOptionsChain({
      chain: visionRes.chain,
      direction: meta.data.direction,
      horizon: meta.data.horizon,
      maxSpreadDebitUsd: spreadBudgetUsd,
    });

    const combinedVerdict = buildCombinedVerdict({
      setup: bestSetup,
      hasChartAnalysis: chartAnalysis !== null,
      evaluation,
      chainDteDays: visionRes.chain.dteDays,
      maxRiskPerTradeUsd: config.max_risk_per_trade_usd,
      chartSymbol: chartAnalysis?.symbol ?? null,
      chainSymbol: visionRes.chain.symbol,
    });

    await persistChainAnalysis({
      analysisId,
      userId: user.id,
      direction: meta.data.direction,
      horizon: meta.data.horizon,
      imageStoragePath: uploadRes.storagePath,
      imageSha256: uploadRes.sha256,
      visionModelUsed: visionRes.modelUsed,
      usedFallbackModel: visionRes.usedFallbackModel,
      chain: visionRes.chain,
      rawWire: visionRes.rawWire,
      evaluation,
      chartAnalysisId: chartAnalysis?.id ?? null,
      combinedVerdict: chartAnalysis ? combinedVerdict : null,
    });

    const imageSignedUrl = await createCaptureSignedUrl(uploadRes.storagePath);

    outcome = "success";
    metric("options.analysis.completed", 1, {
      outcome: "success",
      verdict: evaluation.verdict,
      direction: meta.data.direction,
      horizon: meta.data.horizon,
      combined: combinedVerdict.action,
    });

    return NextResponse.json(
      {
        analysisId,
        imageStoragePath: uploadRes.storagePath,
        imageSignedUrl,
        visionMeta: {
          modelUsed: visionRes.modelUsed,
          usedFallbackModel: visionRes.usedFallbackModel,
          fallbackReason: visionRes.fallbackReason,
          extractionConfidence: visionRes.chain.extractionConfidence,
          ocrNotes: visionRes.chain.ocrNotes,
          normalizationWarnings: visionRes.chain.normalizationWarnings,
        },
        chain: visionRes.chain,
        evaluation,
        chartAnalysisId: chartAnalysis?.id ?? null,
        combinedVerdict,
      },
      { status: 201 }
    );
  } catch (err) {
    metric("options.analysis.completed", 1, { outcome: "error" });
    const message =
      err instanceof Error ? err.message : "Error analizando la cadena de opciones.";
    return NextResponse.json({ error: message }, { status: 422 });
  } finally {
    metric("options.analysis.duration_ms", Math.round(performance.now() - startedAt), {
      outcome,
    });
  }
}
