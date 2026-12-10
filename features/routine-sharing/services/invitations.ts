import crypto from "crypto";
import type { User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email/mailer";
import { buildRoutineInviteEmail } from "@/lib/email/templates/routine-invite";
import { ROUTINE_ITEMS } from "@/lib/seeds/content";
import type { AppData } from "@/lib/types";
import type { InvitationPreview, RoutineInvitation } from "../types";

const MAX_ACTIVE_PARTNERS = 10;
const INVITE_TTL_DAYS = 7;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

export function resolveAppOrigin(request: Request): string {
  const envUrl = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
  if (envUrl && /^https?:\/\//.test(envUrl)) {
    return envUrl;
  }
  const reqOrigin = new URL(request.url).origin;
  if (reqOrigin && reqOrigin !== "null") {
    return reqOrigin;
  }
  const vercelUrl = (process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || "").trim();
  if (vercelUrl) {
    return vercelUrl.startsWith("http") ? vercelUrl : `https://${vercelUrl}`;
  }
  return "http://localhost:3000";
}

function generateToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

function futureExpiryIso(days = INVITE_TTL_DAYS): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

async function resolveOwnerDisplayName(user: User, providedName?: string): Promise<string> {
  const explicit = (providedName || "").trim();
  if (explicit) return explicit;

  const admin = createAdminClient();
  const [profileRes, snapshotRes] = await Promise.all([
    admin.from("profiles").select("name").eq("id", user.id).maybeSingle(),
    admin.from("app_snapshots").select("data").eq("user_id", user.id).maybeSingle(),
  ]);

  const snapshotName = (snapshotRes.data?.data as AppData | undefined)?.profile?.name?.trim();
  const profileName = (profileRes.data?.name as string | undefined)?.trim();
  const metaName =
    (typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name.trim()) ||
    (typeof user.user_metadata?.name === "string" && user.user_metadata.name.trim()) ||
    "";

  return (
    snapshotName ||
    profileName ||
    metaName ||
    user.email?.split("@")[0] ||
    "Tu acompañante"
  );
}

/**
 * Ensures the owner's routine definitions and existing daily routine entries from
 * app_snapshots are present in public.routine_items and public.daily_routines so
 * invited partners see real data right away.
 */
export async function backfillOwnerRoutineData(ownerId: string, ownerName?: string): Promise<void> {
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  const seedItems = ROUTINE_ITEMS.map((item, idx) => ({
    user_id: ownerId,
    item_key: item.key,
    block: item.block,
    label: item.label,
    description: item.description ?? "",
    sort_order: idx + 1,
    is_active: true,
    is_custom: false,
    share_with_partner: Boolean(item.shareWithPartner),
    updated_at: nowIso,
  }));

  await admin
    .from("routine_items")
    .upsert(seedItems, { onConflict: "user_id,item_key" });

  const { data: snap } = await admin
    .from("app_snapshots")
    .select("data")
    .eq("user_id", ownerId)
    .maybeSingle();

  const appData = snap?.data as AppData | undefined;
  const routines = appData?.routines ?? [];
  if (routines.length > 0) {
    const dedup = new Map<string, Record<string, unknown>>();
    for (const r of routines) {
      dedup.set(`${r.date}::${r.item_key}`, {
        user_id: ownerId,
        date: r.date,
        item_key: r.item_key,
        block: r.block,
        status: r.status,
        notes: r.notes || "",
        updated_at: nowIso,
      });
    }
    await admin
      .from("daily_routines")
      .upsert([...dedup.values()], { onConflict: "user_id,date,item_key" });
  }

  const finalName = (ownerName || appData?.profile?.name || "").trim();
  if (finalName) {
    await admin
      .from("profiles")
      .upsert({ id: ownerId, name: finalName, updated_at: nowIso }, { onConflict: "id" });
  }
}

export async function listUserInvitations(userId: string): Promise<{
  sent: RoutineInvitation[];
  received: RoutineInvitation[];
}> {
  const admin = createAdminClient();

  const [sentRes, receivedRes] = await Promise.all([
    admin
      .from("routine_invitations")
      .select("*")
      .eq("owner_id", userId)
      .order("created_at", { ascending: false }),
    admin
      .from("routine_invitations")
      .select("*")
      .eq("invitee_user_id", userId)
      .eq("status", "accepted")
      .is("revoked_at", null)
      .order("accepted_at", { ascending: false }),
  ]);

  return {
    sent: (sentRes.data ?? []) as RoutineInvitation[],
    received: (receivedRes.data ?? []) as RoutineInvitation[],
  };
}

export async function createRoutineInvitation(params: {
  owner: User;
  inviteeEmail: string;
  personalMessage?: string;
  ownerDisplayName?: string;
  origin: string;
}): Promise<{
  invitation: RoutineInvitation;
  inviteUrl: string;
  emailSent: boolean;
  emailReason?: string;
}> {
  const email = normalizeEmail(params.inviteeEmail);
  if (!isValidEmail(email)) {
    throw new Error("Escribe un correo electrónico válido.");
  }

  const ownerEmail = params.owner.email ? normalizeEmail(params.owner.email) : "";
  if (ownerEmail && email === ownerEmail) {
    throw new Error("No puedes enviarte una invitación a tu propio correo.");
  }

  const admin = createAdminClient();

  const { data: existingActive } = await admin
    .from("routine_invitations")
    .select("*")
    .eq("owner_id", params.owner.id)
    .in("status", ["pending", "accepted"])
    .is("revoked_at", null);

  const activeList = (existingActive ?? []) as RoutineInvitation[];
  const alreadyForEmail = activeList.find((r) => normalizeEmail(r.invitee_email) === email);
  if (alreadyForEmail) {
    if (alreadyForEmail.status === "accepted") {
      throw new Error("Esta persona ya tiene acceso activo a tu rutina.");
    }
    throw new Error("Ya existe una invitación pendiente para este correo. Puedes reenviarla desde la lista.");
  }

  if (activeList.length >= MAX_ACTIVE_PARTNERS) {
    throw new Error(`Alcanzaste el límite de ${MAX_ACTIVE_PARTNERS} acompañantes activos o pendientes.`);
  }

  const ownerName = await resolveOwnerDisplayName(params.owner, params.ownerDisplayName);
  const message = (params.personalMessage || "").trim().slice(0, 400);
  const token = generateToken();
  const expiresAt = futureExpiryIso();

  await backfillOwnerRoutineData(params.owner.id, ownerName);

  const { data: created, error } = await admin
    .from("routine_invitations")
    .insert({
      owner_id: params.owner.id,
      owner_display_name: ownerName,
      invitee_email: email,
      personal_message: message,
      token,
      status: "pending",
      expires_at: expiresAt,
    })
    .select("*")
    .single();

  if (error || !created) {
    throw new Error(error?.message || "No se pudo crear la invitación.");
  }

  const invitation = created as RoutineInvitation;
  const inviteUrl = `${params.origin}/acompanar/${invitation.token}`;
  const mailPayload = buildRoutineInviteEmail({
    to: email,
    ownerName,
    inviteUrl,
    personalMessage: message,
    replyTo: ownerEmail || undefined,
  });

  const mailResult = await sendEmail(mailPayload);

  return {
    invitation,
    inviteUrl,
    emailSent: mailResult.sent,
    emailReason: mailResult.reason,
  };
}

export async function getInvitationPreviewByToken(
  token: string,
  currentUser: User | null
): Promise<InvitationPreview | null> {
  const cleanToken = token.trim();
  if (!cleanToken) return null;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("routine_invitations")
    .select("*")
    .eq("token", cleanToken)
    .maybeSingle();

  if (error || !data) return null;
  const inv = data as RoutineInvitation;

  const isExpired =
    inv.status === "expired" ||
    (inv.status === "pending" && new Date(inv.expires_at).getTime() < Date.now());

  const effectiveStatus = isExpired && inv.status === "pending" ? "expired" : inv.status;

  let authState: InvitationPreview["authState"] = "anonymous";
  const signedInEmail = currentUser?.email ? normalizeEmail(currentUser.email) : null;

  if (currentUser) {
    if (currentUser.id === inv.owner_id) {
      authState = "owner_self";
    } else if (
      inv.invitee_user_id === currentUser.id ||
      (signedInEmail && signedInEmail === normalizeEmail(inv.invitee_email))
    ) {
      authState = "matching_user";
    } else {
      authState = "wrong_email";
    }
  }

  const partnershipId =
    inv.status === "accepted" &&
    !inv.revoked_at &&
    currentUser &&
    (currentUser.id === inv.owner_id || currentUser.id === inv.invitee_user_id)
      ? inv.id
      : null;

  return {
    id: inv.id,
    ownerName: inv.owner_display_name || "Tu acompañante",
    personalMessage: inv.personal_message || "",
    maskedInviteeEmail: maskEmail(inv.invitee_email),
    status: effectiveStatus,
    expiresAt: inv.expires_at,
    isExpired,
    authState,
    signedInEmail,
    partnershipId,
  };
}

export async function acceptInvitationByToken(params: {
  token: string;
  user: User;
  displayName?: string;
}): Promise<RoutineInvitation> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("routine_invitations")
    .select("*")
    .eq("token", params.token.trim())
    .maybeSingle();

  if (error || !data) {
    throw new Error("La invitación no existe o ya no está disponible.");
  }

  const inv = data as RoutineInvitation;

  if (inv.status === "revoked" || inv.revoked_at) {
    throw new Error("Esta invitación fue revocada por el anfitrión.");
  }

  if (inv.owner_id === params.user.id) {
    throw new Error("Eres el dueño de esta invitación. Compártela con la persona invitada.");
  }

  const userEmail = params.user.email ? normalizeEmail(params.user.email) : "";
  if (!userEmail || userEmail !== normalizeEmail(inv.invitee_email)) {
    throw new Error(
      `Esta invitación está reservada para ${maskEmail(inv.invitee_email)}. Inicia sesión con ese correo.`
    );
  }

  if (inv.status === "accepted" && inv.invitee_user_id === params.user.id) {
    return inv;
  }

  if (inv.status === "expired" || new Date(inv.expires_at).getTime() < Date.now()) {
    await admin
      .from("routine_invitations")
      .update({ status: "expired", updated_at: new Date().toISOString() })
      .eq("id", inv.id);
    throw new Error("Esta invitación venció. Pide a tu acompañante que te la reenvíe.");
  }

  const nowIso = new Date().toISOString();
  const chosenName =
    (params.displayName || "").trim() ||
    (typeof params.user.user_metadata?.full_name === "string" && params.user.user_metadata.full_name.trim()) ||
    (typeof params.user.user_metadata?.name === "string" && params.user.user_metadata.name.trim()) ||
    userEmail.split("@")[0] ||
    "Acompañante";

  const { data: updated, error: updateErr } = await admin
    .from("routine_invitations")
    .update({
      status: "accepted",
      invitee_user_id: params.user.id,
      invitee_display_name: chosenName,
      accepted_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", inv.id)
    .select("*")
    .single();

  if (updateErr || !updated) {
    throw new Error(updateErr?.message || "No se pudo aceptar la invitación.");
  }

  await admin
    .from("profiles")
    .upsert({ id: params.user.id, name: chosenName, updated_at: nowIso }, { onConflict: "id" });

  return updated as RoutineInvitation;
}

export async function updateInvitationAction(params: {
  token: string;
  actor: User;
  action: "resend" | "revoke" | "update_name";
  displayName?: string;
  origin: string;
}): Promise<{
  invitation: RoutineInvitation;
  inviteUrl: string;
  emailSent?: boolean;
  emailReason?: string;
}> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("routine_invitations")
    .select("*")
    .eq("token", params.token.trim())
    .maybeSingle();

  if (error || !data) {
    throw new Error("Invitación no encontrada.");
  }

  const inv = data as RoutineInvitation;
  const isOwner = inv.owner_id === params.actor.id;
  const isInvitee = inv.invitee_user_id === params.actor.id;

  if (!isOwner && !isInvitee) {
    throw new Error("No tienes permiso para modificar esta invitación.");
  }

  const nowIso = new Date().toISOString();
  const inviteUrl = `${params.origin}/acompanar/${inv.token}`;

  if (params.action === "revoke") {
    const { data: updated, error: revErr } = await admin
      .from("routine_invitations")
      .update({
        status: "revoked",
        revoked_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", inv.id)
      .select("*")
      .single();

    if (revErr || !updated) {
      throw new Error(revErr?.message || "No se pudo revocar la invitación.");
    }
    return { invitation: updated as RoutineInvitation, inviteUrl };
  }

  if (params.action === "update_name") {
    const cleanName = (params.displayName || "").trim().slice(0, 80);
    if (!cleanName) throw new Error("Escribe un nombre válido.");

    const patch = isOwner
      ? { owner_display_name: cleanName, updated_at: nowIso }
      : { invitee_display_name: cleanName, updated_at: nowIso };

    const { data: updated, error: nameErr } = await admin
      .from("routine_invitations")
      .update(patch)
      .eq("id", inv.id)
      .select("*")
      .single();

    if (nameErr || !updated) {
      throw new Error(nameErr?.message || "No se pudo actualizar el nombre.");
    }
    return { invitation: updated as RoutineInvitation, inviteUrl };
  }

  // resend (owner only)
  if (!isOwner) {
    throw new Error("Solo el anfitrión puede reenviar la invitación.");
  }
  if (inv.status === "accepted") {
    throw new Error("Esta invitación ya fue aceptada.");
  }
  if (inv.status === "revoked") {
    throw new Error("Esta invitación fue revocada. Crea una nueva si deseas invitar de nuevo.");
  }

  const nextExpiry = futureExpiryIso();
  const ownerName = await resolveOwnerDisplayName(params.actor, inv.owner_display_name);

  const { data: updated, error: resErr } = await admin
    .from("routine_invitations")
    .update({
      status: "pending",
      owner_display_name: ownerName,
      expires_at: nextExpiry,
      updated_at: nowIso,
    })
    .eq("id", inv.id)
    .select("*")
    .single();

  if (resErr || !updated) {
    throw new Error(resErr?.message || "No se pudo reenviar la invitación.");
  }

  const mailPayload = buildRoutineInviteEmail({
    to: inv.invitee_email,
    ownerName,
    inviteUrl,
    personalMessage: inv.personal_message,
    replyTo: params.actor.email || undefined,
  });
  const mailResult = await sendEmail(mailPayload);

  return {
    invitation: updated as RoutineInvitation,
    inviteUrl,
    emailSent: mailResult.sent,
    emailReason: mailResult.reason,
  };
}
