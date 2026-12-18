import { generateText, Output } from "ai";
import type { NormalizedOptionsChain } from "../types";
import {
  normalizeAndAuditWireChain,
  OptionsChainWireSchema,
  type OptionsChainWire,
} from "../schemas/vision-schema";
import {
  IBKR_VISION_FALLBACK_RECOVERY_NOTE,
  IBKR_VISION_SYSTEM_PROMPT,
} from "../prompts/ibkr-vision-prompt";

export type SupportedImageMediaType = "image/png" | "image/jpeg" | "image/webp";

export const DEFAULT_PRIMARY_VISION_MODEL = "google/gemini-helium";
export const DEFAULT_FALLBACK_VISION_MODEL = "google/gemini-4-neon";

export interface VisionModelCallParams {
  model: string;
  imageBuffer: Buffer;
  mediaType: SupportedImageMediaType;
  reasoningEffort: "minimal" | "low";
  userId: string;
  systemPrompt: string;
  userPrompt: string;
  gatewayFallbackModels?: string[];
}

export type VisionModelRunner = (params: VisionModelCallParams) => Promise<{
  output: OptionsChainWire;
  resolvedModelId?: string;
}>;

export interface VisionExtractionResult {
  chain: NormalizedOptionsChain;
  rawWire: OptionsChainWire;
  modelUsed: string;
  usedFallbackModel: boolean;
  fallbackReason: string | null;
}

async function defaultVisionModelRunner(params: VisionModelCallParams): Promise<{
  output: OptionsChainWire;
  resolvedModelId?: string;
}> {
  const result = await generateText({
    model: params.model,
    temperature: 0,
    reasoning: params.reasoningEffort,
    system: params.systemPrompt,
    output: Output.object({ schema: OptionsChainWireSchema }),
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: params.userPrompt },
          {
            type: "file",
            mediaType: params.mediaType,
            data: params.imageBuffer,
          },
        ],
      },
    ],
    providerOptions: {
      gateway: {
        ...(params.gatewayFallbackModels?.length
          ? { models: params.gatewayFallbackModels }
          : {}),
        tags: ["feature:options-vision", "broker:ibkr"],
        user: params.userId,
      },
    },
  });

  const resolvedModelId = result.response?.modelId || params.model;
  return { output: result.output, resolvedModelId };
}

export function resolveVisionModels(): { primary: string; fallback: string } {
  const primary =
    (process.env.AI_GATEWAY_VISION_MODEL || "").trim() || DEFAULT_PRIMARY_VISION_MODEL;
  const fallback =
    (process.env.AI_GATEWAY_VISION_FALLBACK_MODEL || "").trim() || DEFAULT_FALLBACK_VISION_MODEL;
  return { primary, fallback };
}

/**
 * Extracts raw option chain data from an IBKR screenshot using `google/gemini-helium`
 * (primary, minimal reasoning for speed & cost) with automatic quality/schema fallback
 * to `google/gemini-4-neon` if schema parsing fails, OCR confidence is low, or
 * deterministic coherence checks flag misalignment.
 */
export async function extractOptionsChainFromImage(params: {
  imageBuffer: Buffer;
  mediaType: SupportedImageMediaType;
  userId: string;
  runner?: VisionModelRunner;
}): Promise<VisionExtractionResult> {
  const { primary, fallback } = resolveVisionModels();
  const runner = params.runner ?? defaultVisionModelRunner;

  let primaryError: string | null = null;
  let primaryCandidate: {
    raw: OptionsChainWire;
    chain: NormalizedOptionsChain | null;
    issues: string[];
    resolvedModel: string;
  } | null = null;

  // Pass 1: Primary fast/low-cost model (google/gemini-helium)
  try {
    const res = await runner({
      model: primary,
      imageBuffer: params.imageBuffer,
      mediaType: params.mediaType,
      reasoningEffort: "minimal",
      userId: params.userId,
      systemPrompt: IBKR_VISION_SYSTEM_PROMPT,
      userPrompt:
        "Extract the complete Interactive Brokers option chain table from this screenshot into the structured JSON schema.",
      gatewayFallbackModels: primary !== fallback ? [fallback] : undefined,
    });

    const audit = normalizeAndAuditWireChain(res.output);
    const resolvedModel = res.resolvedModelId || primary;
    const gatewaySwitched = resolvedModel !== primary;

    if (audit.ok && !audit.shouldFallback && audit.chain) {
      return {
        chain: audit.chain,
        rawWire: res.output,
        modelUsed: resolvedModel,
        usedFallbackModel: gatewaySwitched,
        fallbackReason: gatewaySwitched ? "gateway_provider_failover" : null,
      };
    }

    primaryCandidate = {
      raw: res.output,
      chain: audit.chain,
      issues:
        audit.issues.length > 0
          ? audit.issues
          : [
              `Low OCR confidence (${res.output.extraction_confidence}) or insufficient rows (${res.output.rows.length}).`,
            ],
      resolvedModel,
    };
  } catch (err) {
    primaryError = err instanceof Error ? err.message : "Primary vision model failed.";
  }

  // Pass 2: Quality/Schema Fallback to google/gemini-4-neon (if distinct from primary)
  const fallbackReason = primaryError
    ? `primary_error: ${primaryError}`
    : `coherence_or_clarity: ${primaryCandidate?.issues.join("; ") ?? "unknown"}`;

  if (fallback !== primary) {
    try {
      const fbRes = await runner({
        model: fallback,
        imageBuffer: params.imageBuffer,
        mediaType: params.mediaType,
        reasoningEffort: "low",
        userId: params.userId,
        systemPrompt: `${IBKR_VISION_SYSTEM_PROMPT}\n\n${IBKR_VISION_FALLBACK_RECOVERY_NOTE}`,
        userPrompt: `Re-extract this Interactive Brokers option chain carefully. Previous pass flagged: ${fallbackReason}`,
      });

      const fbAudit = normalizeAndAuditWireChain(fbRes.output);
      if (fbAudit.ok && fbAudit.chain) {
        return {
          chain: fbAudit.chain,
          rawWire: fbRes.output,
          modelUsed: fbRes.resolvedModelId || fallback,
          usedFallbackModel: true,
          fallbackReason,
        };
      }

      // If fallback returned a structurally usable chain even with medium/low confidence, prefer it when primary failed
      if (fbAudit.chain && (!primaryCandidate?.chain || fbAudit.issues.length < primaryCandidate.issues.length)) {
        return {
          chain: {
            ...fbAudit.chain,
            normalizationWarnings: [
              ...fbAudit.chain.normalizationWarnings,
              ...fbAudit.issues,
            ],
          },
          rawWire: fbRes.output,
          modelUsed: fbRes.resolvedModelId || fallback,
          usedFallbackModel: true,
          fallbackReason,
        };
      }
    } catch (fbErr) {
      if (!primaryCandidate?.chain) {
        const fbMsg = fbErr instanceof Error ? fbErr.message : "Fallback vision model failed.";
        throw new Error(
          `No se pudo extraer la cadena de opciones (primario: ${primaryError ?? "inválido"}; fallback: ${fbMsg}).`
        );
      }
    }
  }

  // Graceful fallback to primary candidate if it at least yielded usable rows (with warnings attached)
  if (primaryCandidate?.chain) {
    return {
      chain: {
        ...primaryCandidate.chain,
        normalizationWarnings: [
          ...primaryCandidate.chain.normalizationWarnings,
          ...primaryCandidate.issues,
        ],
      },
      rawWire: primaryCandidate.raw,
      modelUsed: primaryCandidate.resolvedModel,
      usedFallbackModel: false,
      fallbackReason,
    };
  }

  throw new Error(
    `No se pudo leer la tabla de opciones en la imagen (${primaryError ?? "estructura inválida"}). Asegúrate de capturar la tabla completa con columnas CALLS · EJERCICIO · PUTS.`
  );
}
