import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { getOrCreateRecurrenteHoldingAccount } from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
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

    const result = await getOrCreateRecurrenteHoldingAccount(user.id);
    outcome = "success";
    metric("finance.recurrente_holding.ensured", 1, {
      created: String(result.created),
      outcome: "success",
    });

    return NextResponse.json(result, { status: result.created ? 201 : 200 });
  } catch (err) {
    metric("finance.recurrente_holding.ensured", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo crear o vincular la Cuenta Recurrente.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.recurrente_holding.duration_ms",
      Math.round(performance.now() - startedAt),
      { outcome }
    );
  }
}
