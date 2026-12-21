import { generateText, Output } from "ai";
import { google } from "@ai-sdk/google";
import type { AiRequestUsageMeta } from "@/features/ai-agent/types/envelope";
import {
  estimateGeminiCostUsd,
  normalizeAiSdkTokenUsage,
  roundUsd6,
} from "@/features/ai-agent/utils/usage-pricing";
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
import {
  formatFriendlyVisionError,
  resolveVisionModelChain,
  type SupportedImageMediaType,
} from "./vision-extractor";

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
  usage?: AiRequestUsageMeta;
}>;

export interface ExecutionVisionResult {
  extracted: ExtractedExecutionFill;
  rawWire: ExecutionFillWire;
  modelUsed: string;
  usedFallbackModel: boolean;
  fallbackReason: string | null;
  usage?: AiRequestUsageMeta;
}

function stripGooglePrefix(modelId: string): string {
  return modelId.replace(/^google\//i, "").trim();
}

function buildExecUsageMeta(params: {
  rawUsage: Parameters<typeof normalizeAiSdkTokenUsage>[0];
  model: string;
  usedFallback: boolean;
  latencyMs: number;
}): AiRequestUsageMeta {
  const tokens = normalizeAiSdkTokenUsage(params.rawUsage);
  return {
    model: params.model,
    usedFallback: params.usedFallback,
    promptTokens: tokens.promptTokens,
    cachedTokens: tokens.cachedTokens,
    candidatesTokens: tokens.candidatesTokens,
    thoughtsTokens: tokens.thoughtsTokens,
    totalTokens: tokens.totalTokens,
    estimatedCostUsd: estimateGeminiCostUsd(tokens, params.model),
    latencyMs: Math.max(1, Math.round(params.latencyMs)),
  };
}

function mergeExecUsage(
  first?: AiRequestUsageMeta,
  second?: AiRequestUsageMeta
): AiRequestUsageMeta | undefined {
  if (!first) return second;
  if (!second) return first;
  return {
    model: second.model,
    usedFallback: first.usedFallback || second.usedFallback,
    promptTokens: first.promptTokens + second.promptTokens,
    cachedTokens: first.cachedTokens + second.cachedTokens,
    candidatesTokens: first.candidatesTokens + second.candidatesTokens,
    thoughtsTokens: first.thoughtsTokens + second.thoughtsTokens,
    totalTokens: first.totalTokens + second.totalTokens,
    estimatedCostUsd: roundUsd6(first.estimatedCostUsd + second.estimatedCostUsd),
    latencyMs: first.latencyMs + second.latencyMs,
  };
}

async function defaultExecutionVisionRunner(params: ExecutionVisionCallParams): Promise<{
  output: ExecutionFillWire;
  resolvedModelId?: string;
  usage?: AiRequestUsageMeta;
}> {
  const startedAt = performance.now();
  if (params.transport === "google-direct") {
    const modelId = stripGooglePrefix(params.model);
    const result = await generateText({
      model: google(modelId),
      maxRetries: 1,
      temperature: 0,
      ...(modelId.includes("2.5") ? {} : { reasoning: params.reasoningEffort }),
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

    const resolvedModelId = result.response?.modelId || modelId;
    return {
      output: result.output,
      resolvedModelId,
      usage: buildExecUsageMeta({
        rawUsage: result.usage,
        model: resolvedModelId,
        usedFallback: false,
        latencyMs: performance.now() - startedAt,
      }),
    };
  }

  const result = await generateText({
    model: params.model,
    maxRetries: 1,
    temperature: 0,
    ...(params.model.includes("2.5") ? {} : { reasoning: params.reasoningEffort }),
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

  const resolvedModelId = result.response?.modelId || params.model;
  return {
    output: result.output,
    resolvedModelId,
    usage: buildExecUsageMeta({
      rawUsage: result.usage,
      model: resolvedModelId,
      usedFallback: false,
      latencyMs: performance.now() - startedAt,
    }),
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
  const { transport, primary, fallback, safetyNet } = resolveVisionModelChain();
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
  let primaryUsage: AiRequestUsageMeta | undefined;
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

    primaryUsage = res.usage;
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
        usage: primaryUsage
          ? { ...primaryUsage, usedFallback: gatewaySwitched }
          : undefined,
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

  const backupModels = [...(fallback !== primary ? [fallback] : []), ...safetyNet];
  const errors: string[] = primaryError ? [primaryError] : [];
  let combinedUsage = primaryUsage;

  for (const backupModel of backupModels) {
    try {
      const fbRes = await runner({
        model: backupModel,
        transport,
        imageBuffer: params.imageBuffer,
        mediaType: params.mediaType,
        reasoningEffort: "low",
        userId: params.userId,
        systemPrompt: `${IBKR_EXECUTION_VISION_SYSTEM_PROMPT}\n\n${IBKR_EXECUTION_FALLBACK_RECOVERY_NOTE}`,
        userPrompt: `${baseUserPrompt} Previous pass flagged: ${fallbackReason}`,
      });

      combinedUsage = mergeExecUsage(
        combinedUsage,
        fbRes.usage ? { ...fbRes.usage, usedFallback: true } : undefined
      );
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
          modelUsed: fbRes.resolvedModelId || backupModel,
          usedFallbackModel: true,
          fallbackReason,
          usage: combinedUsage,
        };
      }
      break;
    } catch (fbErr) {
      const fbMsg = fbErr instanceof Error ? fbErr.message : "Fallback execution vision failed.";
      errors.push(`${backupModel}: ${fbMsg}`);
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
      usage: combinedUsage,
    };
  }

  throw new Error(
    `No se pudo leer la captura de compra/cotización: ${formatFriendlyVisionError(errors)}`
  );
}
