"use client";

import { tryCreateClient } from "@/lib/supabase/client";
import type { RoutineBlock } from "@/lib/seeds/content";
import type { ItemStatus } from "@/lib/types";
import { subDays } from "date-fns";
import { parseLocalDate, todayISO, toLocalISODate } from "@/lib/plan-calendar";
import {
  FIVE_PILLARS_ROUTINE_TEMPLATE,
  STARTER_ROUTINE_TEMPLATE,
  slugifyItemKey,
  type DailyRoutineRecord,
  type InteractionKind,
  type RoutineInteraction,
  type RoutineInvitation,
  type RoutineItemRecord,
} from "../types";

export interface PartnershipSnapshot {
  partnership: RoutineInvitation;
  myItems: RoutineItemRecord[];
  myEntries: DailyRoutineRecord[];
  partnerItems: RoutineItemRecord[];
  partnerEntries: DailyRoutineRecord[];
  interactions: RoutineInteraction[];
}

export async function fetchPartnershipSnapshot(
  partnership: RoutineInvitation,
  myUserId: string,
  daysBack = 30
): Promise<PartnershipSnapshot> {
  const sb = tryCreateClient();
  if (!sb) throw new Error("Supabase no configurado");

  const partnerId =
    partnership.owner_id === myUserId
      ? partnership.invitee_user_id
      : partnership.owner_id;

  const sinceDate = toLocalISODate(subDays(parseLocalDate(todayISO()), daysBack));

  const userIds = partnerId ? [myUserId, partnerId] : [myUserId];

  const [itemsRes, entriesRes, interactionsRes] = await Promise.all([
    sb
      .from("routine_items")
      .select("*")
      .in("user_id", userIds)
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    sb
      .from("daily_routines")
      .select("*")
      .in("user_id", userIds)
      .gte("date", sinceDate)
      .order("date", { ascending: false }),
    sb
      .from("routine_interactions")
      .select("*")
      .eq("partnership_id", partnership.id)
      .gte("date", sinceDate)
      .order("created_at", { ascending: false })
      .limit(150),
  ]);

  if (itemsRes.error) throw new Error(itemsRes.error.message);
  if (entriesRes.error) throw new Error(entriesRes.error.message);
  if (interactionsRes.error) throw new Error(interactionsRes.error.message);

  const allItems = (itemsRes.data ?? []) as RoutineItemRecord[];
  const allEntries = (entriesRes.data ?? []) as DailyRoutineRecord[];
  const interactions = (interactionsRes.data ?? []) as RoutineInteraction[];

  return {
    partnership,
    myItems: allItems.filter((i) => i.user_id === myUserId),
    myEntries: allEntries.filter((e) => e.user_id === myUserId),
    partnerItems: partnerId ? allItems.filter((i) => i.user_id === partnerId) : [],
    partnerEntries: partnerId ? allEntries.filter((e) => e.user_id === partnerId) : [],
    interactions,
  };
}

export async function upsertOwnRoutineStatus(params: {
  userId: string;
  date: string;
  itemKey: string;
  block: RoutineBlock;
  status: ItemStatus;
  notes?: string;
}): Promise<DailyRoutineRecord> {
  const sb = tryCreateClient();
  if (!sb) throw new Error("Supabase no configurado");

  const { data, error } = await sb
    .from("daily_routines")
    .upsert(
      {
        user_id: params.userId,
        date: params.date,
        item_key: params.itemKey,
        block: params.block,
        status: params.status,
        notes: params.notes ?? "",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,date,item_key" }
    )
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "No se pudo guardar el estado del hábito.");
  }
  return data as DailyRoutineRecord;
}

export async function createCustomRoutineItem(params: {
  userId: string;
  block: RoutineBlock;
  label: string;
  description?: string;
  sortOrder?: number;
}): Promise<RoutineItemRecord> {
  const sb = tryCreateClient();
  if (!sb) throw new Error("Supabase no configurado");

  const cleanLabel = params.label.trim();
  if (!cleanLabel) throw new Error("Escribe un nombre para el hábito.");

  const { data, error } = await sb
    .from("routine_items")
    .insert({
      user_id: params.userId,
      item_key: slugifyItemKey(cleanLabel),
      block: params.block,
      label: cleanLabel,
      description: (params.description || "").trim(),
      sort_order: params.sortOrder ?? 100,
      is_active: true,
      is_custom: true,
      share_with_partner: true,
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "No se pudo crear el hábito.");
  }
  return data as RoutineItemRecord;
}

export async function seedRoutineTemplateForUser(
  userId: string,
  template: "five_pillars" | "general"
): Promise<RoutineItemRecord[]> {
  const sb = tryCreateClient();
  if (!sb) throw new Error("Supabase no configurado");

  const nowIso = new Date().toISOString();
  const source =
    template === "five_pillars"
      ? FIVE_PILLARS_ROUTINE_TEMPLATE
      : STARTER_ROUTINE_TEMPLATE;
  const prefix = template === "five_pillars" ? "pilar_partner" : "starter";

  const rows = source.map((item, idx) => ({
    user_id: userId,
    item_key: `${prefix}_${idx + 1}`,
    block: item.block,
    label: item.label,
    description: item.description,
    sort_order: idx + 1,
    is_active: true,
    is_custom: true,
    share_with_partner: true,
    updated_at: nowIso,
  }));

  const { data, error } = await sb
    .from("routine_items")
    .upsert(rows, { onConflict: "user_id,item_key" })
    .select("*");

  if (error) throw new Error(error.message);
  return (data ?? []) as RoutineItemRecord[];
}

export async function seedStarterRoutineForUser(userId: string): Promise<RoutineItemRecord[]> {
  return seedRoutineTemplateForUser(userId, "general");
}

export interface IncomingVerificationSummary {
  byItemKey: Record<string, string[]>;
  dayVerifiers: string[];
}

/**
 * Loads partner OK verifications received by `userId` for a specific date
 * across all active partnerships (used to show live "✓ OK" badges on /rutina).
 */
export async function fetchIncomingVerificationsForDate(
  userId: string,
  date: string
): Promise<IncomingVerificationSummary> {
  const sb = tryCreateClient();
  if (!sb) return { byItemKey: {}, dayVerifiers: [] };

  const [invRes, verRes] = await Promise.all([
    sb
      .from("routine_invitations")
      .select("id, owner_id, owner_display_name, invitee_user_id, invitee_display_name, invitee_email")
      .eq("status", "accepted")
      .is("revoked_at", null),
    sb
      .from("routine_interactions")
      .select("author_id, item_key, partnership_id")
      .eq("target_user_id", userId)
      .eq("date", date)
      .eq("kind", "verify"),
  ]);

  const nameByAuthor = new Map<string, string>();
  for (const inv of invRes.data ?? []) {
    if (inv.owner_id === userId && inv.invitee_user_id) {
      nameByAuthor.set(
        inv.invitee_user_id,
        inv.invitee_display_name || inv.invitee_email?.split("@")[0] || "Acompañante"
      );
    } else if (inv.invitee_user_id === userId) {
      nameByAuthor.set(inv.owner_id, inv.owner_display_name || "Acompañante");
    }
  }

  const byItemKey: Record<string, string[]> = {};
  const dayVerifiersSet = new Set<string>();

  for (const row of verRes.data ?? []) {
    if (row.author_id === userId) continue;
    const label = nameByAuthor.get(row.author_id) || "Acompañante";
    if (!row.item_key) {
      dayVerifiersSet.add(label);
    } else {
      const list = byItemKey[row.item_key] ?? [];
      if (!list.includes(label)) list.push(label);
      byItemKey[row.item_key] = list;
    }
  }

  return {
    byItemKey,
    dayVerifiers: [...dayVerifiersSet],
  };
}

export function subscribeIncomingVerifications(
  userId: string,
  onChange: () => void
): () => void {
  const sb = tryCreateClient();
  if (!sb) return () => {};
  const channel = sb
    .channel(`verifications:${userId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "routine_interactions",
        filter: `target_user_id=eq.${userId}`,
      },
      onChange
    )
    .subscribe();

  return () => {
    void sb.removeChannel(channel);
  };
}

export async function updateCustomRoutineItem(params: {
  id: string;
  label?: string;
  description?: string;
  block?: RoutineBlock;
}): Promise<RoutineItemRecord> {
  const sb = tryCreateClient();
  if (!sb) throw new Error("Supabase no configurado");

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (params.label !== undefined) patch.label = params.label.trim();
  if (params.description !== undefined) patch.description = params.description.trim();
  if (params.block !== undefined) patch.block = params.block;

  const { data, error } = await sb
    .from("routine_items")
    .update(patch)
    .eq("id", params.id)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "No se pudo actualizar el hábito.");
  }
  return data as RoutineItemRecord;
}

export async function archiveRoutineItem(id: string): Promise<void> {
  const sb = tryCreateClient();
  if (!sb) throw new Error("Supabase no configurado");

  const { error } = await sb
    .from("routine_items")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) throw new Error(error.message);
}

export async function createRoutineInteraction(params: {
  partnershipId: string;
  authorId: string;
  targetUserId: string;
  date: string;
  itemKey?: string | null;
  kind: InteractionKind;
  body?: string;
  emoji?: string;
}): Promise<RoutineInteraction> {
  const sb = tryCreateClient();
  if (!sb) throw new Error("Supabase no configurado");

  const { data, error } = await sb
    .from("routine_interactions")
    .insert({
      partnership_id: params.partnershipId,
      author_id: params.authorId,
      target_user_id: params.targetUserId,
      date: params.date,
      item_key: params.itemKey ?? null,
      kind: params.kind,
      body: (params.body || "").trim().slice(0, 500),
      emoji: (params.emoji || "").trim().slice(0, 16),
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "No se pudo enviar la interacción.");
  }
  return data as RoutineInteraction;
}

export async function deleteRoutineInteraction(id: string): Promise<void> {
  const sb = tryCreateClient();
  if (!sb) throw new Error("Supabase no configurado");

  const { error } = await sb.from("routine_interactions").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export function subscribePartnershipRealtime(
  partnershipId: string,
  onChange: () => void
): () => void {
  const sb = tryCreateClient();
  if (!sb) return () => {};

  const channel = sb
    .channel(`partnership:${partnershipId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "daily_routines" },
      onChange
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "routine_items" },
      onChange
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "routine_interactions",
        filter: `partnership_id=eq.${partnershipId}`,
      },
      onChange
    )
    .subscribe();

  return () => {
    void sb.removeChannel(channel);
  };
}
