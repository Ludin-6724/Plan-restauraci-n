import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { acceptInvitationByToken } from "@/features/routine-sharing/services/invitations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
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
      return NextResponse.json(
        { error: "Inicia sesión para aceptar la invitación." },
        { status: 401 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      displayName?: string;
    };

    const partnership = await acceptInvitationByToken({
      token,
      user,
      displayName: body.displayName,
    });

    return NextResponse.json({ partnership });
  } catch (e) {
    const message = e instanceof Error ? e.message : "No se pudo aceptar la invitación.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
