import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getVapidPublicKey, isWebPushConfigured } from "@/lib/push/web-push";
import { validatePushSubscriptionInput } from "@/lib/push/validate-endpoint";
import {
  isColibriHost,
  normalizeHostHeader,
} from "@/lib/pwa/host-manifest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PUSH_SUBSCRIPTIONS_PER_USER = 10;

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
    const { data: rows } = await sb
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
    console.error("[push/subscribe] GET error:", e);
    return NextResponse.json({ error: "Error consultando estado de notificaciones." }, { status: 500 });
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

    const validation = await validatePushSubscriptionInput({
      endpoint,
      p256dh,
      auth,
    });
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error || "Suscripción push inválida." },
        { status: 400 }
      );
    }

    const appHost = resolveRequestHost(request).slice(0, 120);
    const nowIso = new Date().toISOString();
    const userAgent = (request.headers.get("user-agent") || "").slice(0, 240);

    // Use user-scoped RLS client so another user's endpoint row can never be hijacked
    const { data: existingOwn } = await sb
      .from("push_subscriptions")
      .select("id")
      .eq("user_id", user.id)
      .eq("endpoint", endpoint)
      .maybeSingle();

    if (existingOwn) {
      const { error: updateErr } = await sb
        .from("push_subscriptions")
        .update({
          p256dh,
          auth,
          app_host: appHost,
          user_agent: userAgent,
          updated_at: nowIso,
        })
        .eq("id", existingOwn.id)
        .eq("user_id", user.id);

      if (updateErr) {
        console.error("[push/subscribe] update error:", updateErr.message);
        return NextResponse.json(
          { error: "No se pudo actualizar la suscripción push." },
          { status: 500 }
        );
      }
      return NextResponse.json({ ok: true, appHost });
    }

    // Enforce bounded device subscriptions per user (prune oldest beyond cap)
    const { data: ownSubs } = await sb
      .from("push_subscriptions")
      .select("id, updated_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: true });

    if (ownSubs && ownSubs.length >= MAX_PUSH_SUBSCRIPTIONS_PER_USER) {
      const overflowCount = ownSubs.length - MAX_PUSH_SUBSCRIPTIONS_PER_USER + 1;
      const staleIds = ownSubs.slice(0, overflowCount).map((r) => String(r.id));
      if (staleIds.length > 0) {
        await sb
          .from("push_subscriptions")
          .delete()
          .in("id", staleIds)
          .eq("user_id", user.id);
      }
    }

    const { error: insertErr } = await sb.from("push_subscriptions").insert({
      user_id: user.id,
      endpoint,
      p256dh,
      auth,
      app_host: appHost,
      user_agent: userAgent,
      updated_at: nowIso,
    });

    if (insertErr) {
      if (insertErr.code === "23505") {
        return NextResponse.json(
          { error: "Esta suscripción push ya está vinculada a otro dispositivo o cuenta." },
          { status: 409 }
        );
      }
      console.error("[push/subscribe] insert error:", insertErr.message);
      return NextResponse.json(
        { error: "No se pudo guardar la suscripción push." },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, appHost });
  } catch (e) {
    console.error("[push/subscribe] POST error:", e);
    return NextResponse.json(
      { error: "No se pudo guardar la suscripción." },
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

    const body = (await request.json().catch(() => ({}))) as {
      endpoint?: string;
      scope?: "colibri";
    };

    if (body.scope === "colibri") {
      await sb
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

    await sb
      .from("push_subscriptions")
      .delete()
      .eq("user_id", user.id)
      .eq("endpoint", endpoint);

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[push/subscribe] DELETE error:", e);
    return NextResponse.json(
      { error: "No se pudo desactivar la suscripción." },
      { status: 500 }
    );
  }
}
