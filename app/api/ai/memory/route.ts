import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { MEMORY_FACT_CATEGORIES } from "@/features/ai-agent/types/bosque-operations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createFactSchema = z.object({
  category: z.enum(MEMORY_FACT_CATEGORIES).optional().default("general"),
  fact_key: z.string().trim().min(1).max(80).optional(),
  content: z.string().trim().min(1).max(280),
});

function slugifyKey(input: string): string {
  const clean = input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 48);
  return clean || `fact_${Date.now().toString(36)}`;
}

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

    const { data, error: queryErr } = await sb
      .from("agent_memory_facts")
      .select("id, category, fact_key, content, updated_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(30);

    if (queryErr) {
      return NextResponse.json({ error: queryErr.message }, { status: 500 });
    }
    return NextResponse.json({ facts: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error cargando memoria." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = createFactSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dato de memoria inválido." }, { status: 400 });
    }

    const factKey = slugifyKey(parsed.data.fact_key || parsed.data.content);
    const { data, error: upsertErr } = await sb
      .from("agent_memory_facts")
      .upsert(
        {
          user_id: user.id,
          category: parsed.data.category,
          fact_key: factKey,
          content: parsed.data.content,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,fact_key" }
      )
      .select("id, category, fact_key, content, updated_at")
      .single();

    if (upsertErr || !data) {
      return NextResponse.json(
        { error: upsertErr?.message || "No se pudo guardar el dato." },
        { status: 500 }
      );
    }

    return NextResponse.json({ fact: data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error guardando memoria." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const rawBody = (await request.json().catch(() => ({}))) as { id?: string };
    const id = (rawBody.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Falta el ID del dato." }, { status: 400 });
    }

    const { error: delErr } = await sb
      .from("agent_memory_facts")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error eliminando memoria." },
      { status: 500 }
    );
  }
}
