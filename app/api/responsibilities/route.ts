import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { CALENDAR_CATEGORIES } from "@/features/calendar/types";
import {
  RESPONSIBILITY_HORIZONS,
  RESPONSIBILITY_SOURCES,
  RESPONSIBILITY_STATUSES,
} from "@/features/responsibilities/types";
import {
  createResponsibility,
  listResponsibilities,
} from "@/features/responsibilities/services/responsibilities-repository";
import { localDateIsoFromUtc } from "@/features/ai-agent/utils/spanish-datetime-parser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const isoDateField = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .optional();

const isoMonthField = z
  .string()
  .regex(/^\d{4}-\d{2}$/)
  .nullable()
  .optional();

const createResponsibilitySchema = z.object({
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(1500).optional().default(""),
  horizon: z.enum(RESPONSIBILITY_HORIZONS).optional(),
  due_date: isoDateField,
  target_week_start: isoDateField,
  target_month: isoMonthField,
  category: z.enum(CALENDAR_CATEGORIES).optional().default("personal"),
  status: z.enum(RESPONSIBILITY_STATUSES).optional().default("pending"),
  source_journal_id: z.string().uuid().nullable().optional(),
  source_journal_date: isoDateField,
  source_journal_block: z
    .enum(["", "all", "gracias", "verdad", "manana_hare", "reflection", "weekly_notes"])
    .optional()
    .default(""),
  source: z.enum(RESPONSIBILITY_SOURCES).optional(),
  client_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  tz_offset_min: z.number().int().min(-840).max(840).optional(),
});

export async function GET(request: Request) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      outcome = "unauthorized";
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const includeDone = searchParams.get("includeDone") !== "false";
    const includeArchived = searchParams.get("includeArchived") === "true";

    const items = await listResponsibilities({
      userId: user.id,
      includeDone,
      includeArchived,
    });

    outcome = "success";
    metric("responsibilities.listed", 1, { outcome: "success" });
    return NextResponse.json({ items });
  } catch (err) {
    metric("responsibilities.listed", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudieron cargar las responsabilidades.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "responsibilities.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "list", outcome }
    );
  }
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      outcome = "unauthorized";
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = createResponsibilitySchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        {
          error: "Datos inválidos para la responsabilidad.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const todayYmd =
      d.client_date ??
      localDateIsoFromUtc(new Date().toISOString(), d.tz_offset_min ?? 360);

    const item = await createResponsibility({
      userId: user.id,
      todayYmd,
      input: {
        title: d.title,
        notes: d.notes,
        horizon: d.horizon,
        dueDate: d.due_date,
        targetWeekStart: d.target_week_start,
        targetMonth: d.target_month,
        category: d.category,
        status: d.status,
        sourceJournalId: d.source_journal_id,
        sourceJournalDate: d.source_journal_date,
        sourceJournalBlock: d.source_journal_block,
        source: d.source,
      },
    });

    outcome = "success";
    metric("responsibilities.mutated", 1, { action: "create", outcome: "success" });
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    metric("responsibilities.mutated", 1, { action: "create", outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo guardar la responsabilidad.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "responsibilities.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "create", outcome }
    );
  }
}
