import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getInvitationPreviewByToken,
  resolveAppOrigin,
  updateInvitationAction,
} from "@/features/routine-sharing/services/invitations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const sb = await createClient();
    const {
      data: { user },
    } = await sb.auth.getUser();

    const preview = await getInvitationPreviewByToken(token, user ?? null);
    if (!preview) {
      return NextResponse.json(
        { error: "Invitación no encontrada." },
        { status: 404 }
      );
    }

    return NextResponse.json({ preview });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Error cargando invitación.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();

    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      action?: "resend" | "revoke" | "update_name";
      displayName?: string;
    };

    if (!body.action || !["resend", "revoke", "update_name"].includes(body.action)) {
      return NextResponse.json({ error: "Acción inválida." }, { status: 400 });
    }

    const result = await updateInvitationAction({
      token,
      actor: user,
      action: body.action,
      displayName: body.displayName,
      origin: resolveAppOrigin(request),
    });

    return NextResponse.json(result);
  } catch (e) {
    const message = e instanceof Error ? e.message : "No se pudo actualizar la invitación.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
