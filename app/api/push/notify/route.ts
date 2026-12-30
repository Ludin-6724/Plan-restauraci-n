import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPushToUser } from "@/lib/push/web-push";
import { isFinanceHost, normalizeHostHeader } from "@/lib/pwa/host-manifest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type NotifyKind = "test" | "verify" | "nudge" | "cheer" | "comment" | "pillars_completed";

interface NotifyRequestBody {
  kind?: NotifyKind;
  surface?: "bosque" | "finance";
  partnershipId?: string;
  targetUserId?: string;
  itemLabel?: string;
  body?: string;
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

    const payload = (await request.json().catch(() => ({}))) as NotifyRequestBody;
    const kind = payload.kind;

    if (!kind) {
      return NextResponse.json({ error: "Tipo de notificación requerido." }, { status: 400 });
    }

    // Self test notification (host/surface aware for Colibrí Finanzas vs Bosque)
    if (kind === "test") {
      const requestHost = normalizeHostHeader(
        request.headers.get("x-forwarded-host") || request.headers.get("host")
      );
      const isFinance =
        payload.surface === "finance" || isFinanceHost(requestHost);
      const result = await sendPushToUser(
        user.id,
        isFinance
          ? {
              title: "Colibrí Finanzas",
              body: "¡Las notificaciones push están activas en este dispositivo!",
              url: "/finanzas",
              tag: "colibri-finance-test",
              urgency: "high",
              actionLabel: "Abrir Finanzas",
            }
          : {
              title: "Bosque de Restauración",
              body: "¡Las notificaciones push están activas en este dispositivo!",
              url: "/calendario",
              tag: "bosque-test",
              urgency: "high",
              actionLabel: "Abrir calendario",
            }
      );
      metric("push.test_sent", 1, {
        surface: isFinance ? "finance" : "bosque",
        outcome:
          result.sent > 0
            ? "sent"
            : result.reason === "no_subscriptions"
              ? "no_subscriptions"
              : result.reason === "vapid_not_configured"
                ? "unconfigured"
                : "failed",
      });
      return NextResponse.json({ ok: true, ...result });
    }

    const admin = createAdminClient();

    // Notify all active accountability partners when the owner finishes all 5 pillars
    if (kind === "pillars_completed") {
      const { data: partnerships } = await admin
        .from("routine_invitations")
        .select("id, token, owner_id, owner_display_name, invitee_user_id")
        .eq("owner_id", user.id)
        .eq("status", "accepted")
        .is("revoked_at", null);

      const active = (partnerships ?? []).filter((p) => Boolean(p.invitee_user_id));
      let totalSent = 0;

      await Promise.all(
        active.map(async (p) => {
          const ownerName = p.owner_display_name || "Tu acompañante";
          const res = await sendPushToUser(p.invitee_user_id as string, {
            title: `☀️ ${ownerName} completó sus 5 pilares`,
            body: "Entra a revisar su rutina matutina y darle tu OK ✓.",
            url: `/acompanar/${p.token}`,
            tag: `pillars-done-${p.id}`,
            urgency: "high",
            actionLabel: "Revisar rutina",
          });
          totalSent += res.sent;
        })
      );

      return NextResponse.json({ ok: true, sent: totalSent });
    }

    // Targeted partnership notification (verify / nudge / cheer / comment)
    if (!payload.partnershipId || !payload.targetUserId) {
      return NextResponse.json(
        { error: "partnershipId y targetUserId son requeridos." },
        { status: 400 }
      );
    }

    const { data: partnership } = await admin
      .from("routine_invitations")
      .select("id, token, owner_id, owner_display_name, invitee_user_id, invitee_display_name, invitee_email, status, revoked_at")
      .eq("id", payload.partnershipId)
      .eq("status", "accepted")
      .is("revoked_at", null)
      .maybeSingle();

    if (!partnership) {
      return NextResponse.json({ error: "Acompañamiento no activo." }, { status: 403 });
    }

    const isOwner = partnership.owner_id === user.id;
    const isInvitee = partnership.invitee_user_id === user.id;
    if (!isOwner && !isInvitee) {
      return NextResponse.json({ error: "Sin permiso en este acompañamiento." }, { status: 403 });
    }

    const expectedTarget = isOwner ? partnership.invitee_user_id : partnership.owner_id;
    if (!expectedTarget || expectedTarget !== payload.targetUserId) {
      return NextResponse.json({ error: "Destinatario inválido." }, { status: 403 });
    }

    const senderName = isOwner
      ? partnership.owner_display_name || "Tu acompañante"
      : partnership.invitee_display_name ||
        partnership.invitee_email?.split("@")[0] ||
        "Tu acompañante";

    // Target URL: owner goes to /rutina, invitee goes to isolated /acompanar/[token]
    const targetUrl =
      payload.targetUserId === partnership.owner_id
        ? kind === "comment"
          ? "/rutina?tab=acompanamiento"
          : "/rutina"
        : `/acompanar/${partnership.token}`;

    const itemLabel = (payload.itemLabel || "").trim();
    const textBody = (payload.body || "").trim().slice(0, 180);

    let title = "Bosque · Rutina compartida";
    let body = textBody || `${senderName} interactuó con tu rutina.`;

    if (kind === "verify") {
      title = `✅ ${senderName} te dio OK`;
      body = itemLabel
        ? `Visto bueno en «${itemLabel}». ¡Sigue firme!`
        : "¡Visto bueno en tu rutina completa de hoy!";
    } else if (kind === "nudge") {
      title = `💪 ${senderName} te anima hoy`;
      body = itemLabel
        ? `¿Cómo vas con «${itemLabel}»? ¡Tú puedes completarlo!`
        : textBody || "¡Ánimo para completar tus pilares de hoy!";
    } else if (kind === "cheer") {
      title = `👏 Ánimo de ${senderName}`;
      body = textBody || "¡Excelente avance en tu rutina hoy!";
    } else if (kind === "comment") {
      title = `💬 Nota de ${senderName}`;
      body = textBody || "Te dejó un mensaje en tu rutina de hoy.";
    }

    const res = await sendPushToUser(payload.targetUserId, {
      title,
      body,
      url: targetUrl,
      tag: `bosque-${kind}-${partnership.id}`,
      urgency: "high",
      actionLabel: "Abrir rutina",
    });

    return NextResponse.json({ ok: true, ...res });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Error enviando notificación push.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
