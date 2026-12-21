import { generateText, Output } from "ai";
import { google } from "@ai-sdk/google";
import type { AiRequestUsageMeta } from "@/features/ai-agent/types/envelope";
import type { ChartFacts, ChartSlot } from "../types";
import { ChartWireSchema, normalizeAndAuditChartWire, type ChartWire } from "../schemas/chart-vision-schema";
import {
  CHART_SLOT_HINTS,
  CHART_VISION_FALLBACK_NOTE,
  CHART_VISION_SYSTEM_PROMPT,
} from "../prompts/chart-vision-prompt";
import {
  buildAiSdkUsageMeta,
  mergeUsageMetas,
  resolveVisionConfig,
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

  const result =
    params.transport === "google-direct"
      ? await generateText({
          model: google(params.model.replace(/^google\//i, "").trim()),
          temperature: 0,
          reasoning: params.reasoningEffort,
          system: params.systemPrompt,
          output: Output.object({ schema: ChartWireSchema }),
          messages,
          providerOptions: {
            google: { mediaResolution: "MEDIA_RESOLUTION_HIGH", structuredOutputs: true },
          },
        })
      : await generateText({
          model: params.model,
          temperature: 0,
          reasoning: params.reasoningEffort,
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

/**
 * Transcribes one chart screenshot into ChartFacts. Primary model first; falls back to the
 * stronger model when schema parsing fails, confidence is low, or coherence checks fail.
 */
export async function extractChartFactsFromImage(params: {
  imageBuffer: Buffer;
  mediaType: SupportedImageMediaType;
  slot: ChartSlot;
  userId: string;
  runner?: ChartModelRunner;
}): Promise<ChartExtractionResult> {
  const { transport, primary, fallback } = resolveVisionConfig();
  const runner = params.runner ?? defaultChartModelRunner;
  const userPrompt = `${CHART_SLOT_HINTS[params.slot]} Transcribe the visible chart facts into the JSON schema.`;

  let primaryError: string | null = null;
  let primaryUsage: AiRequestUsageMeta | undefined;
  let candidate: { raw: ChartWire; facts: ChartFacts; issues: string[]; model: string } | null =
    null;

  try {
    const res = await runner({
      model: primary,
      transport,
      imageBuffer: params.imageBuffer,
      mediaType: params.mediaType,
      reasoningEffort: "minimal",
      userId: params.userId,
      systemPrompt: CHART_VISION_SYSTEM_PROMPT,
      userPrompt,
      gatewayFallbackModels:
        transport === "vercel-gateway" && primary !== fallback ? [fallback] : undefined,
    });
    primaryUsage = res.usage;
    const audit = normalizeAndAuditChartWire(res.output, params.slot);
    const model = res.resolvedModelId || primary;
    if (audit.facts && !audit.shouldFallback) {
      return {
        facts: audit.facts,
        rawWire: res.output,
        modelUsed: model,
        usedFallbackModel: false,
        auditIssues: [],
        usage: primaryUsage,
      };
    }
    if (audit.facts) {
      candidate = {
        raw: res.output,
        facts: audit.facts,
        issues: audit.issues.length ? audit.issues : ["Low chart clarity."],
        model,
      };
    }
  } catch (err) {
    primaryError = err instanceof Error ? err.message : "Primary chart model failed.";
  }

  if (fallback !== primary) {
    try {
      const reason = primaryError ?? candidate?.issues.join("; ") ?? "invalid structure";
      const fb = await runner({
        model: fallback,
        transport,
        imageBuffer: params.imageBuffer,
        mediaType: params.mediaType,
        reasoningEffort: "low",
        userId: params.userId,
        systemPrompt: `${CHART_VISION_SYSTEM_PROMPT}\n\n${CHART_VISION_FALLBACK_NOTE}`,
        userPrompt: `${userPrompt} Previous pass flagged: ${reason}`,
      });
      const usage = mergeUsageMetas(
        primaryUsage,
        fb.usage ? { ...fb.usage, usedFallback: true } : undefined
      );
      const fbAudit = normalizeAndAuditChartWire(fb.output, params.slot);
      if (fbAudit.facts && (!candidate || fbAudit.issues.length <= candidate.issues.length)) {
        return {
          facts: fbAudit.facts,
          rawWire: fb.output,
          modelUsed: fb.resolvedModelId || fallback,
          usedFallbackModel: true,
          auditIssues: fbAudit.issues,
          usage,
        };
      }
    } catch (fbErr) {
      if (!candidate) {
        const msg = fbErr instanceof Error ? fbErr.message : "Fallback chart model failed.";
        throw new Error(
          `No se pudo leer el gráfico (primario: ${primaryError ?? "inválido"}; fallback: ${msg}).`
        );
      }
    }
  }

  if (candidate) {
    return {
      facts: candidate.facts,
      rawWire: candidate.raw,
      modelUsed: candidate.model,
      usedFallbackModel: false,
      auditIssues: candidate.issues,
      usage: primaryUsage,
    };
  }

  throw new Error(
    `No se pudo leer el gráfico (${primaryError ?? "estructura inválida"}). Usa velas japonesas con las medias etiquetadas y el panel de volumen visible.`
  );
}
