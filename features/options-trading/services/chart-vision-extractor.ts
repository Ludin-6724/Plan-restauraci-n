import { generateText, Output } from "ai";
import { google } from "@ai-sdk/google";
import type { AiRequestUsageMeta } from "@/features/ai-agent/types/envelope";
import type { ChartFacts, ChartSlot } from "../types";
import {
  ChartBatchWireSchema,
  ChartWireSchema,
  normalizeAndAuditChartWire,
  type ChartBatchWire,
  type ChartWire,
} from "../schemas/chart-vision-schema";
import {
  CHART_SLOT_HINTS,
  CHART_VISION_FALLBACK_NOTE,
  CHART_VISION_SYSTEM_PROMPT,
} from "../prompts/chart-vision-prompt";
import {
  buildAiSdkUsageMeta,
  formatFriendlyVisionError,
  mergeUsageMetas,
  resolveVisionModelChain,
  type SupportedImageMediaType,
} from "./vision-extractor";

export interface ChartModelCallParams {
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

export type ChartModelRunner = (params: ChartModelCallParams) => Promise<{
  output: ChartWire;
  resolvedModelId?: string;
  usage?: AiRequestUsageMeta;
}>;

export interface ChartExtractionResult {
  facts: ChartFacts;
  rawWire: ChartWire;
  modelUsed: string;
  usedFallbackModel: boolean;
  auditIssues: string[];
  usage?: AiRequestUsageMeta;
}

export interface ChartBatchUploadItem {
  slot: ChartSlot;
  imageBuffer: Buffer;
  mediaType: SupportedImageMediaType;
}

export interface ChartBatchModelCallParams {
  model: string;
  transport: "google-direct" | "vercel-gateway";
  items: ChartBatchUploadItem[];
  reasoningEffort: "minimal" | "low";
  userId: string;
  systemPrompt: string;
  userPrompt: string;
  gatewayFallbackModels?: string[];
}

export type ChartBatchModelRunner = (params: ChartBatchModelCallParams) => Promise<{
  output: ChartBatchWire;
  resolvedModelId?: string;
  usage?: AiRequestUsageMeta;
}>;

export interface ChartBatchExtractionResult {
  bySlot: Array<{
    slot: ChartSlot;
    facts: ChartFacts;
    auditIssues: string[];
  }>;
  modelUsed: string;
  usedFallbackModel: boolean;
  usage?: AiRequestUsageMeta;
}

async function defaultChartModelRunner(params: ChartModelCallParams) {
  const startedAt = performance.now();
  const messages = [
    {
      role: "user" as const,
      content: [
        { type: "text" as const, text: params.userPrompt },
        { type: "file" as const, mediaType: params.mediaType, data: params.imageBuffer },
      ],
    },
  ];
  const isGemini25 = params.model.includes("2.5");

  const result =
    params.transport === "google-direct"
      ? await generateText({
          model: google(params.model.replace(/^google\//i, "").trim()),
          maxRetries: 1,
          temperature: 0,
          ...(isGemini25 ? {} : { reasoning: params.reasoningEffort }),
          system: params.systemPrompt,
          output: Output.object({ schema: ChartWireSchema }),
          messages,
          providerOptions: {
            google: { mediaResolution: "MEDIA_RESOLUTION_HIGH", structuredOutputs: true },
          },
        })
      : await generateText({
          model: params.model,
          maxRetries: 1,
          temperature: 0,
          ...(isGemini25 ? {} : { reasoning: params.reasoningEffort }),
          system: params.systemPrompt,
          output: Output.object({ schema: ChartWireSchema }),
          messages,
          providerOptions: {
            gateway: {
              ...(params.gatewayFallbackModels?.length
                ? { models: params.gatewayFallbackModels }
                : {}),
              tags: ["feature:options-chart-vision"],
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

async function defaultChartBatchModelRunner(params: ChartBatchModelCallParams) {
  const startedAt = performance.now();
  const content: Array<
    | { type: "text"; text: string }
    | { type: "file"; mediaType: SupportedImageMediaType; data: Buffer }
  > = [{ type: "text", text: params.userPrompt }];

  for (const item of params.items) {
    content.push({
      type: "text",
      text: `[SLOT: ${item.slot}] ${CHART_SLOT_HINTS[item.slot]}`,
    });
    content.push({
      type: "file",
      mediaType: item.mediaType,
      data: item.imageBuffer,
    });
  }

  const isGemini25 = params.model.includes("2.5");
  const result =
    params.transport === "google-direct"
      ? await generateText({
          model: google(params.model.replace(/^google\//i, "").trim()),
          maxRetries: 1,
          temperature: 0,
          ...(isGemini25 ? {} : { reasoning: params.reasoningEffort }),
          system: params.systemPrompt,
          output: Output.object({ schema: ChartBatchWireSchema }),
          messages: [{ role: "user", content }],
          providerOptions: {
            google: { mediaResolution: "MEDIA_RESOLUTION_HIGH", structuredOutputs: true },
          },
        })
      : await generateText({
          model: params.model,
          maxRetries: 1,
          temperature: 0,
          ...(isGemini25 ? {} : { reasoning: params.reasoningEffort }),
          system: params.systemPrompt,
          output: Output.object({ schema: ChartBatchWireSchema }),
          messages: [{ role: "user", content }],
          providerOptions: {
            gateway: {
              ...(params.gatewayFallbackModels?.length
                ? { models: params.gatewayFallbackModels }
                : {}),
              tags: ["feature:options-chart-vision", "mode:batch"],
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

function auditBatchWire(
  wire: ChartBatchWire,
  expectedSlots: ChartSlot[]
): {
  complete: boolean;
  shouldFallback: boolean;
  totalIssues: number;
  bySlot: Array<{ slot: ChartSlot; facts: ChartFacts; auditIssues: string[] }>;
} {
  const wireBySlot = new Map<ChartSlot, ChartWire>();
  for (const entry of wire.charts) {
    if (!wireBySlot.has(entry.slot)) wireBySlot.set(entry.slot, entry);
  }
  const bySlot: Array<{ slot: ChartSlot; facts: ChartFacts; auditIssues: string[] }> = [];
  let shouldFallback = false;
  let totalIssues = 0;

  for (const slot of expectedSlots) {
    const entry = wireBySlot.get(slot);
    if (!entry) {
      return { complete: false, shouldFallback: true, totalIssues: 99, bySlot: [] };
    }
    const audit = normalizeAndAuditChartWire(entry, slot);
    if (!audit.facts) {
      return { complete: false, shouldFallback: true, totalIssues: 99, bySlot: [] };
    }
    if (audit.shouldFallback) shouldFallback = true;
    totalIssues += audit.issues.length;
    bySlot.push({ slot, facts: audit.facts, auditIssues: audit.issues });
  }

  return { complete: true, shouldFallback, totalIssues, bySlot };
}

/**
 * Transcribes 1–3 chart screenshots in a SINGLE multimodal API call (1 RPM instead of 3),
 * with automatic failover across [primary, fallback, ...Free-Tier safety-net models] on
 * 503 high-demand spikes or quota limit: 0 errors.
 */
export async function extractChartsBatchFromImages(params: {
  items: ChartBatchUploadItem[];
  userId: string;
  runner?: ChartBatchModelRunner;
}): Promise<ChartBatchExtractionResult> {
  const { transport, primary, fallback, safetyNet } = resolveVisionModelChain();
  const runner = params.runner ?? defaultChartBatchModelRunner;
  const expectedSlots = params.items.map((i) => i.slot);
  const slotList = expectedSlots.join(", ");
  const basePrompt = `Transcribe ALL ${params.items.length} chart screenshots into the JSON array "charts", emitting one object for each provided slot (${slotList}).`;

  const chain = [primary, ...(fallback !== primary ? [fallback] : []), ...safetyNet];
  const errors: string[] = [];
  let combinedUsage: AiRequestUsageMeta | undefined;
  let bestCandidate: {
    bySlot: Array<{ slot: ChartSlot; facts: ChartFacts; auditIssues: string[] }>;
    totalIssues: number;
    model: string;
    usedFallback: boolean;
  } | null = null;

  for (let i = 0; i < chain.length; i++) {
    const model = chain[i];
    const isPrimary = i === 0;
    try {
      const res = await runner({
        model,
        transport,
        items: params.items,
        reasoningEffort: isPrimary ? "minimal" : "low",
        userId: params.userId,
        systemPrompt: isPrimary
          ? CHART_VISION_SYSTEM_PROMPT
          : `${CHART_VISION_SYSTEM_PROMPT}\n\n${CHART_VISION_FALLBACK_NOTE}`,
        userPrompt: isPrimary
          ? basePrompt
          : `${basePrompt} Previous attempt had issues: ${errors[errors.length - 1] ?? "clarity/alignment"}.`,
        gatewayFallbackModels:
          isPrimary && transport === "vercel-gateway" && chain.length > 1
            ? chain.slice(1)
            : undefined,
      });

      const resolvedModel = res.resolvedModelId || model;
      combinedUsage = mergeUsageMetas(
        combinedUsage,
        res.usage ? { ...res.usage, usedFallback: !isPrimary } : undefined
      );

      const audit = auditBatchWire(res.output, expectedSlots);
      if (audit.complete && !audit.shouldFallback) {
        return {
          bySlot: audit.bySlot,
          modelUsed: resolvedModel,
          usedFallbackModel: !isPrimary,
          usage: combinedUsage,
        };
      }

      if (
        audit.complete &&
        (!bestCandidate || audit.totalIssues < bestCandidate.totalIssues)
      ) {
        bestCandidate = {
          bySlot: audit.bySlot,
          totalIssues: audit.totalIssues,
          model: resolvedModel,
          usedFallback: !isPrimary,
        };
      }
      errors.push(`${model}: low clarity or missing slot`);
      // If we already got a complete fallback result, stop here instead of burning extra safety-net calls
      if (!isPrimary && bestCandidate) break;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Vision model failed.";
      errors.push(`${model}: ${msg}`);
      // Continue immediately to the next model in the chain (e.g. skip quota limit: 0)
    }
  }

  if (bestCandidate) {
    return {
      bySlot: bestCandidate.bySlot,
      modelUsed: bestCandidate.model,
      usedFallbackModel: bestCandidate.usedFallback,
      usage: combinedUsage,
    };
  }

  throw new Error(`No se pudo leer el gráfico: ${formatFriendlyVisionError(errors)}`);
}

/**
 * Transcribes one chart screenshot into ChartFacts. Primary model first; falls back across
 * [fallback, ...safetyNet] on schema/clarity issues or transient 503/quota errors.
 */
export async function extractChartFactsFromImage(params: {
  imageBuffer: Buffer;
  mediaType: SupportedImageMediaType;
  slot: ChartSlot;
  userId: string;
  runner?: ChartModelRunner;
}): Promise<ChartExtractionResult> {
  const { transport, primary, fallback, safetyNet } = resolveVisionModelChain();
  const runner = params.runner ?? defaultChartModelRunner;
  const userPrompt = `${CHART_SLOT_HINTS[params.slot]} Transcribe the visible chart facts into the JSON schema.`;

  const chain = [primary, ...(fallback !== primary ? [fallback] : []), ...safetyNet];
  const errors: string[] = [];
  let combinedUsage: AiRequestUsageMeta | undefined;
  let candidate: {
    raw: ChartWire;
    facts: ChartFacts;
    issues: string[];
    model: string;
    usedFallback: boolean;
  } | null = null;

  for (let i = 0; i < chain.length; i++) {
    const model = chain[i];
    const isPrimary = i === 0;
    try {
      const res = await runner({
        model,
        transport,
        imageBuffer: params.imageBuffer,
        mediaType: params.mediaType,
        reasoningEffort: isPrimary ? "minimal" : "low",
        userId: params.userId,
        systemPrompt: isPrimary
          ? CHART_VISION_SYSTEM_PROMPT
          : `${CHART_VISION_SYSTEM_PROMPT}\n\n${CHART_VISION_FALLBACK_NOTE}`,
        userPrompt: isPrimary
          ? userPrompt
          : `${userPrompt} Previous pass flagged: ${errors[errors.length - 1] ?? "clarity"}.`,
        gatewayFallbackModels:
          isPrimary && transport === "vercel-gateway" && chain.length > 1
            ? chain.slice(1)
            : undefined,
      });

      const resolvedModel = res.resolvedModelId || model;
      combinedUsage = mergeUsageMetas(
        combinedUsage,
        res.usage ? { ...res.usage, usedFallback: !isPrimary } : undefined
      );
      const audit = normalizeAndAuditChartWire(res.output, params.slot);
      if (audit.facts && !audit.shouldFallback) {
        return {
          facts: audit.facts,
          rawWire: res.output,
          modelUsed: resolvedModel,
          usedFallbackModel: !isPrimary,
          auditIssues: [],
          usage: combinedUsage,
        };
      }
      if (audit.facts && (!candidate || audit.issues.length <= candidate.issues.length)) {
        candidate = {
          raw: res.output,
          facts: audit.facts,
          issues: audit.issues.length ? audit.issues : ["Low chart clarity."],
          model: resolvedModel,
          usedFallback: !isPrimary,
        };
      }
      errors.push(audit.issues.join("; ") || "Low chart clarity.");
      if (!isPrimary && candidate) break;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Vision model failed.";
      errors.push(`${model}: ${msg}`);
    }
  }

  if (candidate) {
    return {
      facts: candidate.facts,
      rawWire: candidate.raw,
      modelUsed: candidate.model,
      usedFallbackModel: candidate.usedFallback,
      auditIssues: candidate.issues,
      usage: combinedUsage,
    };
  }

  throw new Error(`No se pudo leer el gráfico: ${formatFriendlyVisionError(errors)}`);
}
