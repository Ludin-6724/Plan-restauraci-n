import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { getFinanceOverview } from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    const rawToday = searchParams.get("today");
    const today =
      rawToday && /^\d{4}-\d{2}-\d{2}$/.test(rawToday)
        ? rawToday
        : new Date().toISOString().slice(0, 10);
    const rawMonth = searchParams.get("month");
    const month =
      rawMonth && /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : today.slice(0, 7);

    const overview = await getFinanceOverview({
      userId: user.id,
      month,
      today,
    });

    outcome = "success";
    metric("finance.overview.loaded", 1, { outcome: "success" });
    return NextResponse.json(overview);
  } catch (err) {
    metric("finance.overview.loaded", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo cargar el resumen de finanzas.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.overview.duration_ms",
      Math.round(performance.now() - startedAt),
      { outcome }
    );
  }
}
