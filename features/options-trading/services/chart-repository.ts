import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  CardonaSetupId,
  ChartFacts,
  ChartSetupAnalysis,
  ChartSlot,
  SetupGrade,
  SetupUserInputs,
} from "../types";
import type { SupportedImageMediaType } from "./vision-extractor";
import { createCaptureSignedUrl, OPTIONS_CAPTURES_BUCKET } from "./trading-repository";

const EXT_BY_MIME: Record<SupportedImageMediaType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export interface ChartImageRef {
  slot: ChartSlot;
  storage_path: string;
  sha256: string;
}

export interface ChartAnalysisRecord {
  id: string;
  symbol: string;
  images: ChartImageRef[];
  imageSignedUrls: Partial<Record<ChartSlot, string | null>>;
  factsAi: ChartFacts[];
  facts: ChartFacts[];
  userInputs: SetupUserInputs;
  setupAnalysis: ChartSetupAnalysis;
  bestSetupId: CardonaSetupId | null;
  bestSetupGrade: SetupGrade;
  confirmedAt: string | null;
  createdAt: string;
}

export async function uploadChartCapture(params: {
  userId: string;
  chartAnalysisId: string;
  slot: ChartSlot;
  imageBuffer: Buffer;
  mediaType: SupportedImageMediaType;
}): Promise<ChartImageRef> {
  const admin = createAdminClient();
  const storagePath = `${params.userId}/charts/${params.chartAnalysisId}_${params.slot.toLowerCase()}.${EXT_BY_MIME[params.mediaType]}`;
  const sha256 = createHash("sha256").update(params.imageBuffer).digest("hex");
  const { error } = await admin.storage
    .from(OPTIONS_CAPTURES_BUCKET)
    .upload(storagePath, params.imageBuffer, { contentType: params.mediaType, upsert: true });
  if (error) {
    console.warn("[options-trading] chart upload failed:", error.message);
    return { slot: params.slot, storage_path: "", sha256 };
  }
  return { slot: params.slot, storage_path: storagePath, sha256 };
}

async function signImages(images: ChartImageRef[]): Promise<Partial<Record<ChartSlot, string | null>>> {
  const entries = await Promise.all(
    images.map(async (img) => [img.slot, await createCaptureSignedUrl(img.storage_path)] as const)
  );
  return Object.fromEntries(entries);
}

function mapRow(row: Record<string, unknown>, signed: Partial<Record<ChartSlot, string | null>>): ChartAnalysisRecord {
  const factsAi = (row.facts_ai as ChartFacts[]) ?? [];
  const confirmed = (row.facts_confirmed as ChartFacts[] | null) ?? null;
  return {
    id: String(row.id),
    symbol: String(row.symbol),
    images: (row.images as ChartImageRef[]) ?? [],
    imageSignedUrls: signed,
    factsAi,
    facts: confirmed ?? factsAi,
    userInputs: (row.user_inputs as SetupUserInputs) ?? {
      signalCandleClosed: false,
      eventWithinOptionLife: false,
    },
    setupAnalysis: row.setup_analysis as ChartSetupAnalysis,
    bestSetupId: (row.best_setup_id as CardonaSetupId | null) ?? null,
    bestSetupGrade: (row.best_setup_grade as SetupGrade) ?? "NO_SETUP",
    confirmedAt: row.confirmed_at ? String(row.confirmed_at) : null,
    createdAt: String(row.created_at),
  };
}

export async function persistChartAnalysis(params: {
  chartAnalysisId: string;
  userId: string;
  images: ChartImageRef[];
  visionModels: Array<{ slot: ChartSlot; model: string; used_fallback: boolean }>;
  factsAi: ChartFacts[];
  userInputs: SetupUserInputs;
  setupAnalysis: ChartSetupAnalysis;
}): Promise<ChartAnalysisRecord> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("options_chart_analyses")
    .insert({
      id: params.chartAnalysisId,
      user_id: params.userId,
      symbol: params.setupAnalysis.symbol || "UNKNOWN",
      images: params.images,
      vision_models: params.visionModels,
      facts_ai: params.factsAi,
      user_inputs: params.userInputs,
      setup_analysis: params.setupAnalysis,
      best_setup_id: params.setupAnalysis.best?.setupId ?? null,
      best_setup_grade: params.setupAnalysis.best?.grade ?? "NO_SETUP",
      playbook_version: params.setupAnalysis.playbookVersion,
    })
    .select("*")
    .single();
  if (error || !data) {
    throw new Error(`Error guardando el análisis del gráfico: ${error?.message ?? "error"}`);
  }
  return mapRow(data as Record<string, unknown>, await signImages(params.images));
}

export async function getChartAnalysisForUser(
  userId: string,
  chartAnalysisId: string
): Promise<ChartAnalysisRecord | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("options_chart_analyses")
    .select("*")
    .eq("id", chartAnalysisId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  const row = data as Record<string, unknown>;
  return mapRow(row, await signImages((row.images as ChartImageRef[]) ?? []));
}

export async function saveConfirmedChartAnalysis(params: {
  userId: string;
  chartAnalysisId: string;
  factsConfirmed: ChartFacts[];
  userInputs: SetupUserInputs;
  setupAnalysis: ChartSetupAnalysis;
}): Promise<ChartAnalysisRecord> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("options_chart_analyses")
    .update({
      facts_confirmed: params.factsConfirmed,
      user_inputs: params.userInputs,
      setup_analysis: params.setupAnalysis,
      symbol: params.setupAnalysis.symbol || "UNKNOWN",
      best_setup_id: params.setupAnalysis.best?.setupId ?? null,
      best_setup_grade: params.setupAnalysis.best?.grade ?? "NO_SETUP",
      playbook_version: params.setupAnalysis.playbookVersion,
      confirmed_at: new Date().toISOString(),
    })
    .eq("id", params.chartAnalysisId)
    .eq("user_id", params.userId)
    .select("*")
    .single();
  if (error || !data) {
    throw new Error(`No se pudo guardar la confirmación del gráfico: ${error?.message ?? "no encontrado"}`);
  }
  const row = data as Record<string, unknown>;
  return mapRow(row, await signImages((row.images as ChartImageRef[]) ?? []));
}
