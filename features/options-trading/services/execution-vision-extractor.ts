import { generateText, Output } from "ai";
import { google } from "@ai-sdk/google";
import type { ExtractedExecutionFill } from "../types";
import {
  ExecutionFillWireSchema,
  normalizeAndAuditExecutionFill,
  type ExecutionFillWire,
} from "../schemas/execution-vision-schema";
import {
  IBKR_EXECUTION_FALLBACK_RECOVERY_NOTE,
  IBKR_EXECUTION_VISION_SYSTEM_PROMPT,
} from "../prompts/ibkr-execution-prompt";
import { resolveVisionConfig, type SupportedImageMediaType } from "./vision-extractor";

export interface ExecutionVisionCallParams {
  model: string;
  transport: "google-direct" | "vercel-gateway";
  imageBuffer: Buffer;
  mediaType: SupportedImageMediaType;
  reasoningEffort: "minimal" | "low";
  userId: string;
  systemPrompt: string;
  userPrompt: string;
  gatewayFallbackModels?: string[];
}

export type ExecutionVisionModelRunner = (params: ExecutionVisionCallParams) => Promise<{
  output: ExecutionFillWire;
  resolvedModelId?: string;
}>;

export interface ExecutionVisionResult {
  extracted: ExtractedExecutionFill;
  rawWire: ExecutionFillWire;
  modelUsed: string;
  usedFallbackModel: boolean;
  fallbackReason: string | null;
}

function stripGooglePrefix(modelId: string): string {
  return modelId.replace(/^google\//i, "").trim();
}

async function defaultExecutionVisionRunner(params: ExecutionVisionCallParams): Promise<{
  output: ExecutionFillWire;
  resolvedModelId?: string;
}> {
  if (params.transport === "google-direct") {
    const modelId = stripGooglePrefix(params.model);
    const result = await generateText({
      model: google(modelId),
      temperature: 0,
      reasoning: params.reasoningEffort,
      system: params.systemPrompt,
      output: Output.object({ schema: ExecutionFillWireSchema }),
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
        google: {
          mediaResolution: "MEDIA_RESOLUTION_HIGH",
          structuredOutputs: true,
        },
      },
    });

    return {
      output: result.output,
      resolvedModelId: result.response?.modelId || modelId,
    };
  }

  const result = await generateText({
    model: params.model,
    temperature: 0,
    reasoning: params.reasoningEffort,
    system: params.systemPrompt,
    output: Output.object({ schema: ExecutionFillWireSchema }),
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
        tags: ["feature:options-execution-vision", "broker:ibkr"],
        user: params.userId,
      },
    },
  });

  return {
    output: result.output,
    resolvedModelId: result.response?.modelId || params.model,
  };
}

/**
 * Extracts execution fill or live option quote fields from an IBKR screenshot using
 * the primary fast model with automatic fallback on incomplete/low-confidence OCR.
 */
export async function extractExecutionFillFromImage(params: {
  imageBuffer: Buffer;
  mediaType: SupportedImageMediaType;
  userId: string;
  mode?: "FILL" | "QUOTE";
  contractHint?: string;
  runner?: ExecutionVisionModelRunner;
}): Promise<ExecutionVisionResult> {
  const { transport, primary, fallback } = resolveVisionConfig();
  const runner = params.runner ?? defaultExecutionVisionRunner;
  const mode = params.mode ?? "FILL";
  const hintLine = params.contractHint
    ? ` Target contract context (focus on this row if multiple rows are visible): ${params.contractHint}.`
    : "";

  const baseUserPrompt =
    mode === "QUOTE"
      ? `Extract the current option price (Last/Mark/Bid/Ask), underlying price, and any visible Greeks (Delta, Theta, IV) from this Interactive Brokers screenshot.${hintLine}`
      : `Extract the Interactive Brokers option purchase/execution confirmation or portfolio position fields (symbol, strike, expiration, quantity, average fill price per share, commission, order type) from this screenshot.${hintLine}`;

  let primaryError: string | null = null;
  let primaryCandidate: {
    raw: ExecutionFillWire;
    extracted: ExtractedExecutionFill | null;
    issues: string[];
    resolvedModel: string;
  } | null = null;

  try {
    const res = await runner({
      model: primary,
      transport,
      imageBuffer: params.imageBuffer,
      mediaType: params.mediaType,
      reasoningEffort: "minimal",
      userId: params.userId,
      systemPrompt: IBKR_EXECUTION_VISION_SYSTEM_PROMPT,
      userPrompt: baseUserPrompt,
      gatewayFallbackModels:
        transport === "vercel-gateway" && primary !== fallback ? [fallback] : undefined,
    });

    const audit = normalizeAndAuditExecutionFill(res.output, mode);
    const resolvedModel = res.resolvedModelId || primary;
    const gatewaySwitched = transport === "vercel-gateway" && resolvedModel !== primary;

    if (audit.ok && !audit.shouldFallback && audit.extracted) {
      return {
        extracted: audit.extracted,
        rawWire: res.output,
        modelUsed: resolvedModel,
        usedFallbackModel: gatewaySwitched,
        fallbackReason: gatewaySwitched ? "gateway_provider_failover" : null,
      };
    }

    primaryCandidate = {
      raw: res.output,
      extracted: audit.extracted,
      issues:
        audit.issues.length > 0
          ? audit.issues
          : [`Low OCR confidence (${res.output.extraction_confidence}).`],
      resolvedModel,
    };
  } catch (err) {
    primaryError = err instanceof Error ? err.message : "Primary execution vision failed.";
  }

  const fallbackReason = primaryError
    ? `primary_error: ${primaryError}`
    : `incomplete_or_low_confidence: ${primaryCandidate?.issues.join("; ") ?? "unknown"}`;

  if (fallback !== primary) {
    try {
      const fbRes = await runner({
        model: fallback,
        transport,
        imageBuffer: params.imageBuffer,
        mediaType: params.mediaType,
        reasoningEffort: "low",
        userId: params.userId,
        systemPrompt: `${IBKR_EXECUTION_VISION_SYSTEM_PROMPT}\n\n${IBKR_EXECUTION_FALLBACK_RECOVERY_NOTE}`,
        userPrompt: `${baseUserPrompt} Previous pass flagged: ${fallbackReason}`,
      });

      const fbAudit = normalizeAndAuditExecutionFill(fbRes.output, mode);
      if (fbAudit.extracted && (fbAudit.ok || !primaryCandidate?.extracted)) {
        return {
          extracted: {
            ...fbAudit.extracted,
            normalizationWarnings: [
              ...fbAudit.extracted.normalizationWarnings,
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
      if (!primaryCandidate?.extracted) {
        const fbMsg = fbErr instanceof Error ? fbErr.message : "Fallback execution vision failed.";
        throw new Error(
          `No se pudo leer la captura de IBKR (primario: ${primaryError ?? "inválido"}; fallback: ${fbMsg}).`
        );
      }
    }
  }

  if (primaryCandidate?.extracted) {
    return {
      extracted: {
        ...primaryCandidate.extracted,
        normalizationWarnings: [
          ...primaryCandidate.extracted.normalizationWarnings,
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
    `No se pudo leer la captura de compra/cotización (${primaryError ?? "sin datos legibles"}). Sube una captura clara de tu orden o posición en IBKR.`
  );
}
