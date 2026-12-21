import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_MESSAGES = 30;
const THREAD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const putBodySchema = z.object({
  messages: z.array(z.record(z.string(), z.unknown())).max(MAX_MESSAGES),
});

function sanitizeMessages(raw: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  return raw.slice(-MAX_MESSAGES).map((m) => {
    const clone = { ...m };
    // Never persist heavy base64 image payloads in Postgres JSONB
    delete clone.imagePreviewUrl;
    delete clone.retryImageDataUrl;
    return clone;
  });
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

    const { data } = await sb
      .from("agent_threads")
      .select("messages, updated_at")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!data || !Array.isArray(data.messages)) {
      return NextResponse.json({ messages: [], updatedAt: null });
    }

    const updatedMs = Date.parse(String(data.updated_at ?? ""));
    if (!Number.isNaN(updatedMs) && Date.now() - updatedMs > THREAD_TTL_MS) {
      return NextResponse.json({ messages: [], updatedAt: null });
    }

    return NextResponse.json({
      messages: data.messages.slice(-MAX_MESSAGES),
      updatedAt: data.updated_at ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo cargar el hilo." },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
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
    const parsed = putBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: "Hilo inválido." }, { status: 400 });
    }

    const clean = sanitizeMessages(parsed.data.messages);
    const updatedAt = new Date().toISOString();
    const { error: upsertErr } = await sb.from("agent_threads").upsert(
      {
        user_id: user.id,
        messages: clean,
        updated_at: updatedAt,
      },
      { onConflict: "user_id" }
    );

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, updatedAt });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo guardar el hilo." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    await sb.from("agent_threads").delete().eq("user_id", user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo limpiar el hilo." },
      { status: 500 }
    );
  }
}
