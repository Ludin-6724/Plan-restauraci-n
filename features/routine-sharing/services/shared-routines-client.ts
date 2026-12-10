"use client";

import { tryCreateClient } from "@/lib/supabase/client";
import type { RoutineBlock } from "@/lib/seeds/content";
import type { ItemStatus } from "@/lib/types";
import { subDays } from "date-fns";
import { parseLocalDate, todayISO, toLocalISODate } from "@/lib/plan-calendar";
import {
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
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "No se pudo crear el hábito.");
  }
  return data as RoutineItemRecord;
}

export async function seedStarterRoutineForUser(userId: string): Promise<RoutineItemRecord[]> {
  const sb = tryCreateClient();
  if (!sb) throw new Error("Supabase no configurado");

  const nowIso = new Date().toISOString();
  const rows = STARTER_ROUTINE_TEMPLATE.map((item, idx) => ({
    user_id: userId,
    item_key: `starter_${idx + 1}`,
    block: item.block,
    label: item.label,
    description: item.description,
    sort_order: idx + 1,
    is_active: true,
    is_custom: true,
    updated_at: nowIso,
  }));

  const { data, error } = await sb
    .from("routine_items")
    .upsert(rows, { onConflict: "user_id,item_key" })
    .select("*");

  if (error) throw new Error(error.message);
  return (data ?? []) as RoutineItemRecord[];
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
