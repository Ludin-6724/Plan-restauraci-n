import { after, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { hasValidImageMagicBytes } from "@/lib/security/image-validation";
import { logAiUsageSafely } from "@/features/ai-agent/services/usage-service";
import type { AiRequestUsageMeta } from "@/features/ai-agent/types/envelope";
import { parseLocaleNumber } from "@/features/options-trading/engine/number-normalizer";
import { extractExecutionFillFromImage } from "@/features/options-trading/services/execution-vision-extractor";
import type { SupportedImageMediaType } from "@/features/options-trading/services/vision-extractor";
import {
  DisciplineGateError,
  getTradeByIdForUser,
  listTradeCheckins,
  uploadTradeArtifactCapture,
} from "@/features/options-trading/services/trading-repository";
import { runTradeProfitabilityCheckin } from "@/features/options-trading/services/agent-tools-ready";
import type { ExtractedExecutionFill } from "@/features/options-trading/types";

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

const ManualRecheckSchema = z.object({
  currentOptionPrice: z.number().nonnegative(),
  currentUnderlyingPrice: z.number().positive().nullable().optional(),
  currentBid: z.number().nonnegative().nullable().optional(),
  currentAsk: z.number().nonnegative().nullable().optional(),
  currentDelta: z.number().min(-1).max(1).nullable().optional(),
  currentTheta: z.number().nullable().optional(),
  currentIvPct: z.number().positive().nullable().optional(),
  userNote: z.string().max(1000).optional(),
  skipAiAdvice: z.boolean().optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json({ error: "ID de trade inválido." }, { status: 400 });
    }
    const checkins = await listTradeCheckins(user.id, id);
    return NextResponse.json({ checkins });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error cargando historial de revisiones.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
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
    const contentType = request.headers.get("content-type") || "";

    let currentOptionPrice: number | null = null;
    let currentUnderlyingPrice: number | null = null;
    let currentBid: number | null = null;
    let currentAsk: number | null = null;
    let currentDelta: number | null = null;
    let currentTheta: number | null = null;
    let currentIvPct: number | null = null;
    let userNote = "";
    let captureStoragePath = "";
    let source: "MANUAL" | "SCREENSHOT_OCR" = "MANUAL";
    let skipAiAdvice = false;
    let extractedQuote: ExtractedExecutionFill | null = null;
    let quoteOcrUsage: AiRequestUsageMeta | undefined;

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const rawOptionPrice = parseLocaleNumber(String(form.get("currentOptionPrice") ?? ""));
      const rawUnderlying = parseLocaleNumber(String(form.get("currentUnderlyingPrice") ?? ""));
      userNote = String(form.get("userNote") ?? "").trim();
      skipAiAdvice = String(form.get("skipAiAdvice") ?? "") === "true";

      const file = form.get("image");
      if (file instanceof File && file.size > 0) {
        if (!ALLOWED_MIME_SET.has(file.type as SupportedImageMediaType)) {
          outcome = "bad_request";
          return NextResponse.json(
            { error: "Formato no soportado. Usa PNG, JPEG o WEBP." },
            { status: 400 }
          );
        }
        if (file.size > MAX_IMAGE_BYTES) {
          outcome = "bad_request";
          return NextResponse.json(
            { error: "La imagen debe pesar menos de 5 MB." },
            { status: 400 }
          );
        }

        const trade = await getTradeByIdForUser(user.id, tradeId);
        if (!trade) {
          outcome = "not_found";
          return NextResponse.json({ error: "Trade no encontrado." }, { status: 404 });
        }

        const mediaType = file.type as SupportedImageMediaType;
        const imageBuffer = Buffer.from(await file.arrayBuffer());
        if (!hasValidImageMagicBytes(imageBuffer, mediaType)) {
          outcome = "bad_request";
          return NextResponse.json(
            { error: "El archivo no corresponde a una imagen PNG, JPEG o WEBP válida." },
            { status: 400 }
          );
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
            folder: "checkins",
            imageBuffer,
            mediaType,
          }),
          extractExecutionFillFromImage({
            imageBuffer,
            mediaType,
            userId: user.id,
            mode: "QUOTE",
            contractHint,
          }),
        ]);

        captureStoragePath = uploadRes.storagePath;
        extractedQuote = visionRes.extracted;
        quoteOcrUsage = visionRes.usage;
        source = "SCREENSHOT_OCR";

        currentOptionPrice =
          rawOptionPrice ??
          visionRes.extracted.currentMarkPrice ??
          visionRes.extracted.avgFillPrice;
        currentUnderlyingPrice = rawUnderlying ?? visionRes.extracted.underlyingPrice;
        currentBid = visionRes.extracted.bid;
        currentAsk = visionRes.extracted.ask;
        currentDelta = visionRes.extracted.delta;
        currentTheta = visionRes.extracted.theta;
        currentIvPct = visionRes.extracted.ivPct;
      } else {
        currentOptionPrice = rawOptionPrice;
        currentUnderlyingPrice = rawUnderlying;
      }

      if (currentOptionPrice === null || currentOptionPrice < 0) {
        outcome = "bad_request";
        return NextResponse.json(
          {
            error:
              "Ingresa el precio actual de la opción o sube una captura clara con el precio visible.",
          },
          { status: 400 }
        );
      }
    } else {
      const rawBody = await request.json().catch(() => ({}));
      const parsed = ManualRecheckSchema.safeParse(rawBody);
      if (!parsed.success) {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "Datos inválidos para revisar rentabilidad.", issues: parsed.error.issues },
          { status: 400 }
        );
      }
      currentOptionPrice = parsed.data.currentOptionPrice;
      currentUnderlyingPrice = parsed.data.currentUnderlyingPrice ?? null;
      currentBid = parsed.data.currentBid ?? null;
      currentAsk = parsed.data.currentAsk ?? null;
      currentDelta = parsed.data.currentDelta ?? null;
      currentTheta = parsed.data.currentTheta ?? null;
      currentIvPct = parsed.data.currentIvPct ?? null;
      userNote = parsed.data.userNote ?? "";
      skipAiAdvice = Boolean(parsed.data.skipAiAdvice);
    }

    const result = await runTradeProfitabilityCheckin({
      userId: user.id,
      tradeId,
      currentOptionPrice,
      currentUnderlyingPrice,
      currentBid,
      currentAsk,
      currentDelta,
      currentTheta,
      currentIvPct,
      userNote,
      captureStoragePath,
      source,
      skipAiAdvice,
    });

    const uid = user.id;
    if (quoteOcrUsage || result.advisorUsage) {
      const ocrMeta = quoteOcrUsage;
      const advMeta = result.advisorUsage;
      after(async () => {
        if (ocrMeta) {
          await logAiUsageSafely({
            userId: uid,
            status: "ok",
            featureSource: "options_fill_ocr",
            conversationAction: "OPTIONS_QUOTE_OCR",
            operationsCount: 1,
            usage: ocrMeta,
            hasImage: true,
          });
        }
        if (advMeta) {
          await logAiUsageSafely({
            userId: uid,
            status: "ok",
            featureSource: "options_health_advisor",
            conversationAction: "OPTIONS_HEALTH_ADVISOR",
            operationsCount: 1,
            usage: advMeta,
            hasImage: false,
          });
        }
      });
    }

    outcome = "success";
    metric("options.recheck.completed", 1, {
      outcome: "success",
      source,
      action: result.health.action,
      ai_used: String(Boolean(result.aiAdvice)),
    });

    return NextResponse.json(
      {
        checkin: result.checkin,
        health: result.health,
        aiAdvice: result.aiAdvice,
        extractedQuote,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof DisciplineGateError) {
      outcome = "bad_request";
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    metric("options.recheck.completed", 1, { outcome: "error" });
    const message =
      err instanceof Error ? err.message : "No se pudo revisar la rentabilidad del trade.";
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    metric("options.recheck.duration_ms", Math.round(performance.now() - startedAt), { outcome });
  }
}
