import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { ChartFactsSchema } from "@/features/options-trading/schemas/chart-vision-schema";
import { evaluateCardonaSetups } from "@/features/options-trading/engine/setup-engine";
import {
  getChartAnalysisForUser,
  saveConfirmedChartAnalysis,
} from "@/features/options-trading/services/chart-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const ConfirmSchema = z.object({
  facts: z.array(ChartFactsSchema).min(1).max(3),
  userInputs: z.object({
    signalCandleClosed: z.boolean(),
    eventWithinOptionLife: z.boolean(),
  }),
});

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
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
    return NextResponse.json({ error: "ID de análisis inválido." }, { status: 400 });
  }
  const record = await getChartAnalysisForUser(user.id, id);
  if (!record) {
    return NextResponse.json({ error: "Análisis de gráfico no encontrado." }, { status: 404 });
  }
  return NextResponse.json({ chartAnalysis: record });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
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
      return NextResponse.json({ error: "ID de análisis inválido." }, { status: 400 });
    }
    const parsed = ConfirmSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Datos del checklist inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const existing = await getChartAnalysisForUser(user.id, id);
    if (!existing) {
      return NextResponse.json({ error: "Análisis de gráfico no encontrado." }, { status: 404 });
    }

    // Slots must match the uploaded images: users can correct facts, not invent charts.
    const uploadedSlots = new Set(existing.factsAi.map((f) => f.slot));
    const facts = parsed.data.facts.filter((f) => uploadedSlots.has(f.slot));
    if (facts.length !== uploadedSlots.size) {
      return NextResponse.json(
        { error: "El checklist debe incluir exactamente los gráficos subidos." },
        { status: 400 }
      );
    }

    const setupAnalysis = evaluateCardonaSetups({ facts, inputs: parsed.data.userInputs });
    const record = await saveConfirmedChartAnalysis({
      userId: user.id,
      chartAnalysisId: id,
      factsConfirmed: facts,
      userInputs: parsed.data.userInputs,
      setupAnalysis,
    });

    metric("options.chart_analysis.confirmed", 1, {
      outcome: "success",
      grade: setupAnalysis.best?.grade ?? "NO_SETUP",
    });
    return NextResponse.json({ chartAnalysis: record });
  } catch (err) {
    metric("options.chart_analysis.confirmed", 1, { outcome: "error" });
    const message = err instanceof Error ? err.message : "No se pudo confirmar el gráfico.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
