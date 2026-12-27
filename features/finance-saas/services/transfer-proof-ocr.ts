import { MediaResolution, Type, type Schema } from "@google/genai";
import { z } from "zod";
import {
  FALLBACK_GEMINI_MODEL,
  getGeminiClient,
  getGeminiModel,
  getGeminiVisionModel,
} from "@/lib/gemini/client";
import { buildThinkingConfigForModel } from "@/features/ai-agent/services/agent-router";
import {
  estimateGeminiCostUsd,
  normalizeGeminiTokenUsage,
} from "@/features/ai-agent/utils/usage-pricing";
import type { AiRequestUsageMeta } from "@/features/ai-agent/types/envelope";
import type { PaymentProofConfidence } from "../types";

const TRANSFER_OCR_TIMEOUT_MS = 25_000;

export interface ExtractedTransferProof {
  bankName: string;
  amountGtq: number | null;
  transferDate: string | null;
  referenceNumber: string;
  destinationHint: string;
  ocrConfidence: PaymentProofConfidence;
  summary: string;
}

const rawProofSchema = z.object({
  bank_name: z.string().nullable().optional().default(null),
  amount_gtq: z.number().nullable().optional().default(null),
  transfer_date: z.string().nullable().optional().default(null),
  reference_number: z.string().nullable().optional().default(null),
  destination_hint: z.string().nullable().optional().default(null),
  ocr_confidence: z.enum(["high", "medium", "low"]).optional().default("medium"),
  summary: z.string().nullable().optional().default(null),
});

const TRANSFER_PROOF_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ["ocr_confidence"],
  properties: {
    bank_name: { type: Type.STRING, nullable: true },
    amount_gtq: { type: Type.NUMBER, nullable: true },
    transfer_date: { type: Type.STRING, nullable: true },
    reference_number: { type: Type.STRING, nullable: true },
    destination_hint: { type: Type.STRING, nullable: true },
    ocr_confidence: { type: Type.STRING, enum: ["high", "medium", "low"] },
    summary: { type: Type.STRING, nullable: true },
  },
};

const TRANSFER_PROOF_SYSTEM_PROMPT = `
Eres un extractor contable estricto para comprobantes de transferencia bancaria de Guatemala (Banco Industrial / Bi en Línea, Banrural, BAC Credomatic, G&T Continental, BAM, Promerica, Bantrab, Ficohsa, Nexa, ACH Guatemala).

Devuelve SIEMPRE JSON estricto siguiendo el esquema. NUNCA inventes montos ni números de boleta/referencia si no son legibles.
REGLAS:
1. bank_name: nombre corto del banco emisor o plataforma visible (ej. "Banco Industrial", "Banrural", "BAC Credomatic", "G&T Continental", "ACH Guatemala").
2. amount_gtq: monto numérico transferido en Quetzales (convierte comas correctamente, ej. "Q 100.00" -> 100, "Q129.00" -> 129). Si está en dólares, coloca null y explícalo en summary.
3. transfer_date: fecha de la transferencia en formato YYYY-MM-DD. Recuerda que en Guatemala las fechas vienen en DD/MM/YYYY (el primer número es el DÍA).
4. reference_number: número exacto de autorización, boleta, referencia, comprobante u operación (sin inventar).
5. destination_hint: titular o últimos dígitos visibles de la cuenta destino si aparecen.
6. ocr_confidence: "high" solo si monto y número de boleta se leen nítidamente; "medium" si hay duda parcial; "low" si la imagen no parece comprobante o está borrosa.
7. summary: resumen breve (máx. 180 caracteres) en español neutro profesional.
`.trim();

export function normalizeExtractedTransferProof(raw: unknown): ExtractedTransferProof {
  const parsed = rawProofSchema.parse(raw);
  const amount =
    parsed.amount_gtq !== null &&
    parsed.amount_gtq !== undefined &&
    Number.isFinite(parsed.amount_gtq) &&
    parsed.amount_gtq > 0
      ? Math.round(parsed.amount_gtq * 100) / 100
      : null;

  const date =
    parsed.transfer_date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.transfer_date.trim())
      ? parsed.transfer_date.trim()
      : null;

  return {
    bankName: (parsed.bank_name ?? "").trim().slice(0, 120),
    amountGtq: amount,
    transferDate: date,
    referenceNumber: (parsed.reference_number ?? "").trim().slice(0, 120),
    destinationHint: (parsed.destination_hint ?? "").trim().slice(0, 120),
    ocrConfidence: parsed.ocr_confidence,
    summary: (parsed.summary ?? "").trim().slice(0, 400),
  };
}

export async function extractTransferProofFromImage(params: {
  base64Data: string;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
}): Promise<{
  extracted: ExtractedTransferProof;
  usage: AiRequestUsageMeta;
  usedFallbackModel: boolean;
}> {
  const ai = getGeminiClient();
  const primaryModel = getGeminiVisionModel();
  const fallbackModel =
    getGeminiModel() !== primaryModel ? getGeminiModel() : FALLBACK_GEMINI_MODEL;
  const startedAt = performance.now();

  const runModel = async (model: string, withOptionalHints: boolean) => {
    const thinkingConfig = withOptionalHints
      ? buildThinkingConfigForModel(model)
      : undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const req = ai.models.generateContent({
        model,
        contents: [
          {
            text: "Extrae banco, monto en Quetzales, fecha (YYYY-MM-DD), número de boleta/referencia y cuenta destino de este comprobante de transferencia bancaria.",
          },
          {
            inlineData: {
              mimeType: params.mimeType,
              data: params.base64Data,
            },
          },
        ],
        config: {
          systemInstruction: TRANSFER_PROOF_SYSTEM_PROMPT,
          responseMimeType: "application/json",
          responseSchema: TRANSFER_PROOF_SCHEMA,
          temperature: 0.05,
          maxOutputTokens: 700,
          ...(thinkingConfig ? { thinkingConfig } : {}),
          ...(withOptionalHints
            ? { mediaResolution: MediaResolution.MEDIA_RESOLUTION_HIGH }
            : {}),
        },
      });
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Tiempo agotado al leer el comprobante.")),
          TRANSFER_OCR_TIMEOUT_MS
        );
      });
      return await Promise.race([req, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  let response;
  let modelUsed = primaryModel;
  let usedFallbackModel = false;

  try {
    try {
      response = await runModel(primaryModel, true);
    } catch (firstErr) {
      const msg = (
        firstErr instanceof Error ? firstErr.message : String(firstErr)
      ).toLowerCase();
      if (
        (msg.includes("thinking") || msg.includes("media_resolution")) &&
        msg.includes("400")
      ) {
        response = await runModel(primaryModel, false);
      } else {
        throw firstErr;
      }
    }
  } catch (err) {
    if (primaryModel !== fallbackModel) {
      modelUsed = fallbackModel;
      usedFallbackModel = true;
      response = await runModel(fallbackModel, true);
    } else {
      throw err;
    }
  }

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error(
      "No se pudo leer el comprobante. Sube una imagen más nítida o ingresa el número de boleta."
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new Error("El lector de comprobantes devolvió un formato inesperado.");
  }

  const extracted = normalizeExtractedTransferProof(parsedJson);
  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
  const resolvedModel = response.modelVersion?.trim() || modelUsed;
  const tokens = normalizeGeminiTokenUsage(response.usageMetadata);
  const usage: AiRequestUsageMeta = {
    model: resolvedModel,
    usedFallback: usedFallbackModel,
    promptTokens: tokens.promptTokens,
    cachedTokens: tokens.cachedTokens,
    candidatesTokens: tokens.candidatesTokens,
    thoughtsTokens: tokens.thoughtsTokens,
    totalTokens: tokens.totalTokens,
    estimatedCostUsd: estimateGeminiCostUsd(tokens, resolvedModel),
    latencyMs,
  };

  return { extracted, usage, usedFallbackModel };
}
