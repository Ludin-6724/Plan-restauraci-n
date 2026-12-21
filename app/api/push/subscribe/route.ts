import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getVapidPublicKey, isWebPushConfigured } from "@/lib/push/web-push";
import {
  isColibriHost,
  normalizeHostHeader,
} from "@/lib/pwa/host-manifest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function resolveRequestHost(request: Request): string {
  return normalizeHostHeader(
    request.headers.get("x-forwarded-host") || request.headers.get("host")
  );
}

export async function GET(request: Request) {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();

    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const currentHost = resolveRequestHost(request);
    const admin = createAdminClient();
    const { data: rows } = await admin
      .from("push_subscriptions")
      .select("id, app_host")
      .eq("user_id", user.id);

    const list = rows ?? [];
    const colibriSubscribedCount = list.filter((r) =>
      isColibriHost(String(r.app_host ?? ""))
    ).length;
    const currentHostSubscribedCount = currentHost
      ? list.filter(
          (r) => normalizeHostHeader(String(r.app_host ?? "")) === currentHost
        ).length
      : list.length;

    return NextResponse.json({
      configured: isWebPushConfigured(),
      publicKey: getVapidPublicKey() || null,
      currentHost,
      isColibriHost: isColibriHost(currentHost),
      subscribedCount: list.length,
      currentHostSubscribedCount,
      colibriSubscribedCount,
      hasColibriSubscriptions: colibriSubscribedCount > 0,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Error consultando push.";
    return NextResponse.json({ error: message }, { status: 500 });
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

    const body = (await request.json().catch(() => ({}))) as {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
    };

    const endpoint = (body.endpoint || "").trim();
    const p256dh = (body.keys?.p256dh || "").trim();
    const auth = (body.keys?.auth || "").trim();

    if (!endpoint || !p256dh || !auth) {
      return NextResponse.json(
        { error: "Suscripción push incompleta." },
        { status: 400 }
      );
    }

    const appHost = resolveRequestHost(request).slice(0, 120);
    const admin = createAdminClient();
    const { error: upsertErr } = await admin.from("push_subscriptions").upsert(
      {
        user_id: user.id,
        endpoint,
        p256dh,
        auth,
        app_host: appHost,
        user_agent: (request.headers.get("user-agent") || "").slice(0, 240),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" }
    );

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, appHost });
  } catch (e) {
    const message =
      e instanceof Error ? e.message : "No se pudo guardar la suscripción.";
    return NextResponse.json({ error: message }, { status: 500 });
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

    const body = (await request.json().catch(() => ({}))) as {
      endpoint?: string;
      scope?: "colibri";
    };

    const admin = createAdminClient();

    if (body.scope === "colibri") {
      await admin
        .from("push_subscriptions")
        .delete()
        .eq("user_id", user.id)
        .ilike("app_host", "colibri%");
      return NextResponse.json({ ok: true, scope: "colibri" });
    }

    const endpoint = (body.endpoint || "").trim();
    if (!endpoint) {
      return NextResponse.json({ error: "Falta endpoint." }, { status: 400 });
    }

    await admin
      .from("push_subscriptions")
      .delete()
      .eq("user_id", user.id)
      .eq("endpoint", endpoint);

    return NextResponse.json({ ok: true });
  } catch (e) {
    const message =
      e instanceof Error ? e.message : "No se pudo desactivar la suscripción.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
