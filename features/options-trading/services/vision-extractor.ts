import { generateText, Output } from "ai";
import { google } from "@ai-sdk/google";
import type { AiRequestUsageMeta } from "@/features/ai-agent/types/envelope";
import {
  estimateGeminiCostUsd,
  normalizeAiSdkTokenUsage,
  roundUsd6,
} from "@/features/ai-agent/utils/usage-pricing";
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

export const DEFAULT_PRIMARY_VISION_MODEL = "gemini-helium";
export const DEFAULT_FALLBACK_VISION_MODEL = "gemini-4-neon";
export const DEFAULT_CHART_VISION_MODEL = "gemini-4-neon";
export const DEFAULT_TEXT_ADVISOR_MODEL = "gemini-3.5-flash-lite";
/** Resilient modern Flash safety-net models used only if primary + fallback both throw (503 / quota). */
export const VISION_SAFETY_NET_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"] as const;

export interface VisionModelCallParams {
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

export type VisionModelRunner = (params: VisionModelCallParams) => Promise<{
  output: OptionsChainWire;
  resolvedModelId?: string;
  usage?: AiRequestUsageMeta;
}>;

export interface VisionExtractionResult {
  chain: NormalizedOptionsChain;
  rawWire: OptionsChainWire;
  modelUsed: string;
  usedFallbackModel: boolean;
  fallbackReason: string | null;
  usage?: AiRequestUsageMeta;
}

function stripGooglePrefix(modelId: string): string {
  return modelId.replace(/^google\//i, "").trim();
}

function ensureGooglePrefix(modelId: string): string {
  const clean = modelId.trim();
  return clean.includes("/") ? clean : `google/${clean}`;
}

export function resolveVisionConfig(): {
  transport: "google-direct" | "vercel-gateway";
  primary: string;
  fallback: string;
} {
  const hasDirectGoogleKey = Boolean((process.env.GOOGLE_GENERATIVE_AI_API_KEY || "").trim());

  if (hasDirectGoogleKey) {
    const primary = stripGooglePrefix(
      (process.env.GOOGLE_VISION_MODEL || process.env.AI_GATEWAY_VISION_MODEL || "").trim() ||
        DEFAULT_PRIMARY_VISION_MODEL
    );
    const fallback = stripGooglePrefix(
      (
        process.env.GOOGLE_VISION_FALLBACK_MODEL ||
        process.env.AI_GATEWAY_VISION_FALLBACK_MODEL ||
        ""
      ).trim() || DEFAULT_FALLBACK_VISION_MODEL
    );
    return { transport: "google-direct", primary, fallback };
  }

  const primary = ensureGooglePrefix(
    (process.env.AI_GATEWAY_VISION_MODEL || "").trim() || DEFAULT_PRIMARY_VISION_MODEL
  );
  const fallback = ensureGooglePrefix(
    (process.env.AI_GATEWAY_VISION_FALLBACK_MODEL || "").trim() || DEFAULT_FALLBACK_VISION_MODEL
  );
  return { transport: "vercel-gateway", primary, fallback };
}

/**
 * Deduplicated ordered vision model chain: [primary, fallback, ...safetyNet].
 * Matches transport prefixing (`google/...` for Vercel Gateway, bare id for Google direct).
 */
export function resolveVisionModelChain(): {
  transport: "google-direct" | "vercel-gateway";
  primary: string;
  fallback: string;
  safetyNet: string[];
} {
  const { transport, primary, fallback } = resolveVisionConfig();
  const format = (id: string) =>
    transport === "google-direct" ? stripGooglePrefix(id) : ensureGooglePrefix(id);
  const seen = new Set<string>([primary, fallback]);
  const safetyNet: string[] = [];
  for (const m of VISION_SAFETY_NET_MODELS) {
    const formatted = format(m);
    if (!seen.has(formatted)) {
      seen.add(formatted);
      safetyNet.push(formatted);
    }
  }
  return { transport, primary, fallback, safetyNet };
}

/**
 * Chart-vision model chain (candlesticks, wicks >= 2x body, 4 moving averages across 1-3 charts).
 * Uses `gemini-4-neon` primary for superior visual precision, failing over to fast Flash models
 * (`gemini-helium` -> `gemini-3.8-flash` -> `gemini-3.5-flash-lite`) on 503 or quota errors.
 */
export function resolveChartVisionModelChain(): {
  transport: "google-direct" | "vercel-gateway";
  primary: string;
  backups: string[];
} {
  const { transport, primary: ocrPrimary, fallback: ocrFallback, safetyNet } =
    resolveVisionModelChain();
  const format = (id: string) =>
    transport === "google-direct" ? stripGooglePrefix(id) : ensureGooglePrefix(id);
  const envOverride = (
    process.env.GOOGLE_CHART_VISION_MODEL ||
    process.env.AI_GATEWAY_CHART_VISION_MODEL ||
    ""
  ).trim();
  const primary = format(envOverride || DEFAULT_CHART_VISION_MODEL);
  const seen = new Set<string>([primary]);
  const backups: string[] = [];
  for (const m of [ocrPrimary, ocrFallback, ...safetyNet]) {
    const formatted = format(m);
    if (!seen.has(formatted)) {
      seen.add(formatted);
      backups.push(formatted);
    }
  }
  return { transport, primary, backups };
}

/**
 * Text-only advisor model chain (translating verified deterministic trade-health JSON to Spanish).
 * Decoupled from heavy vision models: `gemini-3.5-flash-lite` -> `gemini-3.1-flash-lite` -> `gemini-helium`.
 */
export function resolveTextAdvisorModelChain(): {
  transport: "google-direct" | "vercel-gateway";
  models: string[];
} {
  const { transport, primary: ocrPrimary } = resolveVisionConfig();
  const format = (id: string) =>
    transport === "google-direct" ? stripGooglePrefix(id) : ensureGooglePrefix(id);
  const envModel = (process.env.GEMINI_MODEL || "").trim();
  const raw = [envModel || DEFAULT_TEXT_ADVISOR_MODEL, "gemini-3.1-flash-lite", ocrPrimary];
  const seen = new Set<string>();
  const models: string[] = [];
  for (const m of raw) {
    const formatted = format(m);
    if (formatted && !seen.has(formatted)) {
      seen.add(formatted);
      models.push(formatted);
    }
  }
  return { transport, models };
}

export function formatFriendlyVisionError(rawMessages: string[]): string {
  const joined = rawMessages.join(" ").toLowerCase();
  if (
    joined.includes("high demand") ||
    joined.includes("503") ||
    joined.includes("quota") ||
    joined.includes("rate-limit") ||
    joined.includes("429") ||
    joined.includes("resource_exhausted")
  ) {
    return "Los servidores de visión de Google están saturados o alcanzaron el límite temporal del plan gratuito. Espera 15–30 segundos y vuelve a intentar (o configura un modelo Flash con cuota disponible).";
  }
  return rawMessages[0] || "Error temporal al leer la imagen.";
}

export function buildAiSdkUsageMeta(params: {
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

export function mergeUsageMetas(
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

async function defaultVisionModelRunner(params: VisionModelCallParams): Promise<{
  output: OptionsChainWire;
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
      usage: buildAiSdkUsageMeta({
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
  return {
    output: result.output,
    resolvedModelId,
    usage: buildAiSdkUsageMeta({
      rawUsage: result.usage,
      model: resolvedModelId,
      usedFallback: false,
      latencyMs: performance.now() - startedAt,
    }),
  };
}

/**
 * Extracts raw option chain data from an IBKR screenshot using `gemini-helium`
 * (primary, minimal reasoning for speed & cost) with automatic quality/schema fallback
 * to `gemini-4-neon` if schema parsing fails, OCR confidence is low, or
 * deterministic coherence checks flag misalignment.
 *
 * Uses Google Cloud directly via `@ai-sdk/google` when `GOOGLE_GENERATIVE_AI_API_KEY`
 * is set; otherwise falls back to Vercel AI Gateway.
 */
export async function extractOptionsChainFromImage(params: {
  imageBuffer: Buffer;
  mediaType: SupportedImageMediaType;
  userId: string;
  runner?: VisionModelRunner;
}): Promise<VisionExtractionResult> {
  const { transport, primary, fallback, safetyNet } = resolveVisionModelChain();
  const runner = params.runner ?? defaultVisionModelRunner;

  let primaryError: string | null = null;
  let primaryUsage: AiRequestUsageMeta | undefined;
  let primaryCandidate: {
    raw: OptionsChainWire;
    chain: NormalizedOptionsChain | null;
    issues: string[];
    resolvedModel: string;
  } | null = null;

  // Pass 1: Primary fast/low-cost model (gemini-helium)
  try {
    const res = await runner({
      model: primary,
      transport,
      imageBuffer: params.imageBuffer,
      mediaType: params.mediaType,
      reasoningEffort: "minimal",
      userId: params.userId,
      systemPrompt: IBKR_VISION_SYSTEM_PROMPT,
      userPrompt:
        "Extract the complete Interactive Brokers option chain table from this screenshot into the structured JSON schema.",
      gatewayFallbackModels:
        transport === "vercel-gateway" && primary !== fallback ? [fallback] : undefined,
    });

    primaryUsage = res.usage;
    const audit = normalizeAndAuditWireChain(res.output);
    const resolvedModel = res.resolvedModelId || primary;
    const gatewaySwitched = transport === "vercel-gateway" && resolvedModel !== primary;

    if (audit.ok && !audit.shouldFallback && audit.chain) {
      return {
        chain: audit.chain,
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

  // Pass 2+: Fallback model, plus Free-Tier safety-net models if fallback throws (e.g. quota limit: 0 or 503)
  const fallbackReason = primaryError
    ? `primary_error: ${primaryError}`
    : `coherence_or_clarity: ${primaryCandidate?.issues.join("; ") ?? "unknown"}`;

  const backupModels = [
    ...(fallback !== primary ? [fallback] : []),
    ...safetyNet,
  ];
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
        systemPrompt: `${IBKR_VISION_SYSTEM_PROMPT}\n\n${IBKR_VISION_FALLBACK_RECOVERY_NOTE}`,
        userPrompt: `Re-extract this Interactive Brokers option chain carefully. Previous pass flagged: ${fallbackReason}`,
      });

      combinedUsage = mergeUsageMetas(
        combinedUsage,
        fbRes.usage ? { ...fbRes.usage, usedFallback: true } : undefined
      );
      const fbAudit = normalizeAndAuditWireChain(fbRes.output);
      if (fbAudit.ok && fbAudit.chain) {
        return {
          chain: fbAudit.chain,
          rawWire: fbRes.output,
          modelUsed: fbRes.resolvedModelId || backupModel,
          usedFallbackModel: true,
          fallbackReason,
          usage: combinedUsage,
        };
      }

      if (
        fbAudit.chain &&
        (!primaryCandidate?.chain || fbAudit.issues.length < primaryCandidate.issues.length)
      ) {
        return {
          chain: {
            ...fbAudit.chain,
            normalizationWarnings: [
              ...fbAudit.chain.normalizationWarnings,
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
      // Backup returned a structured response (did not throw) -> no need to keep trying safety-net models
      break;
    } catch (fbErr) {
      const fbMsg = fbErr instanceof Error ? fbErr.message : "Fallback vision model failed.";
      errors.push(`${backupModel}: ${fbMsg}`);
      // Continue to next safety-net model on API/quota/503 failure
    }
  }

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
      usage: combinedUsage,
    };
  }

  throw new Error(
    `No se pudo leer la tabla de opciones: ${formatFriendlyVisionError(errors)}`
  );
}
