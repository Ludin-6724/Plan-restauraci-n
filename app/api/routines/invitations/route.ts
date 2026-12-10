import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSmtpConfigured } from "@/lib/email/mailer";
import {
  createRoutineInvitation,
  listUserInvitations,
  resolveAppOrigin,
} from "@/features/routine-sharing/services/invitations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

    const { sent, received } = await listUserInvitations(user.id);
    const origin = resolveAppOrigin(request);

    return NextResponse.json({
      sent,
      received,
      origin,
      smtpConfigured: isSmtpConfigured(),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Error listando invitaciones.";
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
      email?: string;
      personalMessage?: string;
      ownerDisplayName?: string;
    };

    const result = await createRoutineInvitation({
      owner: user,
      inviteeEmail: body.email ?? "",
      personalMessage: body.personalMessage,
      ownerDisplayName: body.ownerDisplayName,
      origin: resolveAppOrigin(request),
    });

    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    const message = e instanceof Error ? e.message : "No se pudo crear la invitación.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
