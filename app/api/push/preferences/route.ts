import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface PushPreferencesRecord {
  timezone: string;
  morning_enabled: boolean;
  morning_time: string;
  night_enabled: boolean;
  night_time: string;
  partner_rescue_enabled: boolean;
  partner_rescue_time: string;
}

const DEFAULT_PREFS: PushPreferencesRecord = {
  timezone: "America/Mexico_City",
  morning_enabled: true,
  morning_time: "06:30",
  night_enabled: true,
  night_time: "21:30",
  partner_rescue_enabled: true,
  partner_rescue_time: "11:30",
};

function isValidTimeHHMM(v: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

function isValidTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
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

    const admin = createAdminClient();
    const { data } = await admin
      .from("push_preferences")
      .select(
        "timezone, morning_enabled, morning_time, night_enabled, night_time, partner_rescue_enabled, partner_rescue_time"
      )
      .eq("user_id", user.id)
      .maybeSingle();

    return NextResponse.json({
      preferences: (data as PushPreferencesRecord | null) ?? DEFAULT_PREFS,
      hasSaved: Boolean(data),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Error cargando preferencias.";
    return NextResponse.json({ error: message }, { status: 500 });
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

    const body = (await request.json().catch(() => ({}))) as Partial<PushPreferencesRecord>;

    const timezone =
      typeof body.timezone === "string" && isValidTimezone(body.timezone.trim())
        ? body.timezone.trim()
        : DEFAULT_PREFS.timezone;

    const morning_time =
      typeof body.morning_time === "string" && isValidTimeHHMM(body.morning_time.trim())
        ? body.morning_time.trim()
        : DEFAULT_PREFS.morning_time;

    const night_time =
      typeof body.night_time === "string" && isValidTimeHHMM(body.night_time.trim())
        ? body.night_time.trim()
        : DEFAULT_PREFS.night_time;

    const partner_rescue_time =
      typeof body.partner_rescue_time === "string" &&
      isValidTimeHHMM(body.partner_rescue_time.trim())
        ? body.partner_rescue_time.trim()
        : DEFAULT_PREFS.partner_rescue_time;

    const record: PushPreferencesRecord = {
      timezone,
      morning_enabled: body.morning_enabled !== false,
      morning_time,
      night_enabled: body.night_enabled !== false,
      night_time,
      partner_rescue_enabled: body.partner_rescue_enabled !== false,
      partner_rescue_time,
    };

    const admin = createAdminClient();
    const { error: upsertErr } = await admin.from("push_preferences").upsert(
      {
        user_id: user.id,
        ...record,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, preferences: record });
  } catch (e) {
    const message = e instanceof Error ? e.message : "No se pudieron guardar las preferencias.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
