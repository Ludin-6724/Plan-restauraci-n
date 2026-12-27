import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { SAT_DECLARATION_STATUSES } from "@/features/finance/types";
import {
  listFinanceSatDeclarations,
  upsertFinanceSatDeclaration,
} from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const upsertDeclarationSchema = z.object({
  periodMonth: z.string().regex(/^\d{4}-\d{2}$/),
  status: z.enum(SAT_DECLARATION_STATUSES),
  paidTaxGtq: z.number().finite().min(0).max(10_000_000).nullable().optional(),
  satFormReference: z.string().trim().max(120).optional().default(""),
  notes: z.string().trim().max(500).optional().default(""),
  txDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  logExpenseFromAccountId: z.string().uuid().nullable().optional(),
});

export async function GET() {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }
    const declarations = await listFinanceSatDeclarations(user.id, 12);
    return NextResponse.json({ declarations });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudieron cargar las declaraciones SAT.",
      },
      { status: 500 }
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
    const parsed = upsertDeclarationSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos de declaración SAT inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await upsertFinanceSatDeclaration(user.id, parsed.data);
    outcome = "success";
    metric("finance.sat_declaration.updated", 1, {
      status: parsed.data.status,
      outcome: "success",
    });
    return NextResponse.json(result);
  } catch (err) {
    metric("finance.sat_declaration.updated", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo guardar la declaración SAT.",
      },
      { status: 400 }
    );
  } finally {
    metric(
      "finance.sat_declaration.duration_ms",
      Math.round(performance.now() - startedAt),
      { outcome }
    );
  }
}
