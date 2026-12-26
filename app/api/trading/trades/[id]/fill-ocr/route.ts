import { after, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  hasValidImageMagicBytes,
  parseAndValidateImageDataUrl,
} from "@/lib/security/image-validation";
import { logAiUsageSafely } from "@/features/ai-agent/services/usage-service";
import { reconcileExecutionWithTrade } from "@/features/options-trading/engine/execution-reconciler";
import { extractExecutionFillFromImage } from "@/features/options-trading/services/execution-vision-extractor";
import type { SupportedImageMediaType } from "@/features/options-trading/services/vision-extractor";
import {
  createDraftExecutionRecord,
  getOrInitRiskConfig,
  getTradeByIdForUser,
  uploadTradeArtifactCapture,
} from "@/features/options-trading/services/trading-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_SET = new Set<SupportedImageMediaType>([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

const uuidSchema = z.string().uuid();

function parseBase64DataUrl(dataUrl: string): {
  buffer: Buffer;
  mediaType: SupportedImageMediaType;
} | null {
  const validated = parseAndValidateImageDataUrl(dataUrl, MAX_IMAGE_BYTES);
  if (!validated) return null;
  return { buffer: validated.buffer, mediaType: validated.mimeType };
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id: tradeId } = await context.params;
    if (!uuidSchema.safeParse(tradeId).success) {
      outcome = "bad_request";
      return NextResponse.json({ error: "ID de trade inválido." }, { status: 400 });
    }
    const [trade, config] = await Promise.all([
      getTradeByIdForUser(user.id, tradeId),
      getOrInitRiskConfig(user.id),
    ]);

    if (!trade) {
      outcome = "not_found";
      return NextResponse.json({ error: "Ticket o trade no encontrado." }, { status: 404 });
    }
    if (trade.status !== "PLANNED" && trade.status !== "OPEN") {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Solo puedes subir captura de compra a tickets guardados o trades activos." },
        { status: 400 }
      );
    }

    const contentType = request.headers.get("content-type") || "";
    let imageBuffer: Buffer | null = null;
    let mediaType: SupportedImageMediaType | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("image");
      if (!(file instanceof File)) {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "Adjunta la captura de compra en el campo 'image'." },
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
        return NextResponse.json({ error: "La imagen debe pesar menos de 5 MB." }, { status: 400 });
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
      const body = (await request.json().catch(() => ({}))) as { imageDataUrl?: unknown };
      if (typeof body.imageDataUrl !== "string") {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "Envía la captura de compra mediante multipart/form-data o imageDataUrl." },
          { status: 400 }
        );
      }
      const decoded = parseBase64DataUrl(body.imageDataUrl);
      if (!decoded || decoded.buffer.byteLength <= 0 || decoded.buffer.byteLength > MAX_IMAGE_BYTES) {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "Imagen base64 inválida o mayor a 5 MB." },
          { status: 400 }
        );
      }
      imageBuffer = decoded.buffer;
      mediaType = decoded.mediaType;
    }

    const sideText = trade.direction === "BULLISH" ? "CALL" : "PUT";
    const strikeText = trade.short_strike
      ? `${trade.long_strike}/${trade.short_strike}`
      : `${trade.long_strike}`;
    const contractHint = `${trade.symbol} ${strikeText} ${sideText}${trade.expiration_date ? ` exp ${trade.expiration_date}` : ""}`;

    const [uploadRes, visionRes] = await Promise.all([
      uploadTradeArtifactCapture({
        userId: user.id,
        tradeId,
        folder: "fills",
        imageBuffer,
        mediaType,
      }),
      extractExecutionFillFromImage({
        imageBuffer,
        mediaType,
        userId: user.id,
        mode: "FILL",
        contractHint,
      }),
    ]);

    if (visionRes.usage) {
      const uid = user.id;
      const usageMeta = visionRes.usage;
      after(async () => {
        await logAiUsageSafely({
          userId: uid,
          status: "ok",
          featureSource: "options_fill_ocr",
          conversationAction: "OPTIONS_FILL_OCR",
          operationsCount: 1,
          usage: usageMeta,
          hasImage: true,
        });
      });
    }

    const reconciliation = reconcileExecutionWithTrade({
      trade: {
        symbol: trade.symbol,
        direction: trade.direction,
        strategyType: trade.strategy_type,
        longStrike: trade.long_strike,
        shortStrike: trade.short_strike,
        expirationDate: trade.expiration_date,
        entryLimitMid: trade.entry_limit_mid,
        underlyingPriceAtEntry: trade.underlying_price_at_entry,
        invalidationUnderlyingPrice: trade.invalidation_underlying_price,
        contractsRecommended: trade.contracts_recommended,
        contractsOpened: trade.contracts_opened,
        maxRiskUsd: trade.max_risk_usd,
        estimatedRiskPerContractUsd: trade.estimated_risk_per_contract_usd,
        entryGreeks: trade.entry_greeks_json,
        sizingMode: config.sizing_mode,
        maxContractsHardLimit: config.max_contracts_hard_limit,
      },
      extracted: visionRes.extracted,
    });

    const execution = await createDraftExecutionRecord({
      userId: user.id,
      tradeId,
      executionKind: "ENTRY_FILL",
      imageStoragePath: uploadRes.storagePath,
      imageSha256: uploadRes.sha256,
      visionModelUsed: visionRes.modelUsed,
      usedFallbackModel: visionRes.usedFallbackModel,
      extracted: visionRes.extracted,
      rawWire: visionRes.rawWire,
      slippageTotalUsd: reconciliation.slippageTotalUsd,
      warnings: reconciliation.warnings,
    });

    outcome = "success";
    metric("options.fill_ocr.completed", 1, {
      outcome: "success",
      fallback: String(visionRes.usedFallbackModel),
      blocking_mismatch: String(reconciliation.hasBlockingMismatch),
    });

    return NextResponse.json(
      {
        execution,
        extracted: visionRes.extracted,
        reconciliation,
        imageSignedUrl: execution.image_signed_url,
        visionMeta: {
          modelUsed: visionRes.modelUsed,
          usedFallbackModel: visionRes.usedFallbackModel,
          fallbackReason: visionRes.fallbackReason,
          extractionConfidence: visionRes.extracted.extractionConfidence,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    metric("options.fill_ocr.completed", 1, { outcome: "error" });
    const message =
      err instanceof Error ? err.message : "No se pudo leer la captura de compra de IBKR.";
    return NextResponse.json({ error: message }, { status: 422 });
  } finally {
    metric("options.fill_ocr.duration_ms", Math.round(performance.now() - startedAt), { outcome });
  }
}
