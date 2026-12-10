"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RoutineBlock } from "@/lib/seeds/content";
import type { ItemStatus } from "@/lib/types";
import { todayISO } from "@/lib/plan-calendar";
import {
  computeRoutineSummaries,
  computeSharedStreakAnd14Days,
  type DailyRoutineRecord,
  type InteractionKind,
  type RoutineInteraction,
  type RoutineInvitation,
  type RoutineItemRecord,
} from "../types";
import {
  archiveRoutineItem,
  createCustomRoutineItem,
  createRoutineInteraction,
  deleteRoutineInteraction,
  fetchPartnershipSnapshot,
  seedRoutineTemplateForUser,
  subscribePartnershipRealtime,
  updateCustomRoutineItem,
  upsertOwnRoutineStatus,
} from "../services/shared-routines-client";
import { notifyPartnerPush } from "@/features/notifications/push-client";

export function useSharedPartnership(
  partnership: RoutineInvitation | null,
  myUserId: string | null
) {
  const [myItems, setMyItems] = useState<RoutineItemRecord[]>([]);
  const [myEntries, setMyEntries] = useState<DailyRoutineRecord[]>([]);
  const [partnerItems, setPartnerItems] = useState<RoutineItemRecord[]>([]);
  const [partnerEntries, setPartnerEntries] = useState<DailyRoutineRecord[]>([]);
  const [interactions, setInteractions] = useState<RoutineInteraction[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentKey = partnership && myUserId ? `${partnership.id}:${myUserId}` : null;

  const reload = useCallback(async () => {
    if (!partnership || !myUserId) return;
    try {
      const snap = await fetchPartnershipSnapshot(partnership, myUserId);
      setMyItems(snap.myItems);
      setMyEntries(snap.myEntries);
      setPartnerItems(snap.partnerItems);
      setPartnerEntries(snap.partnerEntries);
      setInteractions(snap.interactions);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error cargando rutina compartida.");
    } finally {
      setLoadedKey(`${partnership.id}:${myUserId}`);
    }
  }, [partnership, myUserId]);

  useEffect(() => {
    if (!partnership || !myUserId) return;
    let active = true;
    const key = `${partnership.id}:${myUserId}`;

    (async () => {
      try {
        const snap = await fetchPartnershipSnapshot(partnership, myUserId);
        if (!active) return;
        setMyItems(snap.myItems);
        setMyEntries(snap.myEntries);
        setPartnerItems(snap.partnerItems);
        setPartnerEntries(snap.partnerEntries);
        setInteractions(snap.interactions);
        setError(null);
      } catch (e) {
        if (!active) return;
        setError(e instanceof Error ? e.message : "Error cargando rutina compartida.");
      } finally {
        if (active) setLoadedKey(key);
      }
    })();

    const unsub = subscribePartnershipRealtime(partnership.id, () => {
      if (reloadTimer.current) clearTimeout(reloadTimer.current);
      reloadTimer.current = setTimeout(() => {
        if (active) void reload();
      }, 250);
    });

    return () => {
      active = false;
      unsub();
      if (reloadTimer.current) clearTimeout(reloadTimer.current);
    };
  }, [partnership, myUserId, reload]);

  const loading = Boolean(currentKey && loadedKey !== currentKey);

  const partnerId = useMemo(() => {
    if (!partnership || !myUserId) return null;
    return partnership.owner_id === myUserId
      ? partnership.invitee_user_id
      : partnership.owner_id;
  }, [partnership, myUserId]);

  const partnerName = useMemo(() => {
    if (!partnership || !myUserId) return "Tu acompañante";
    if (partnership.owner_id === myUserId) {
      return partnership.invitee_display_name || partnership.invitee_email.split("@")[0] || "Acompañante";
    }
    return partnership.owner_display_name || "Anfitrión";
  }, [partnership, myUserId]);

  const myName = useMemo(() => {
    if (!partnership || !myUserId) return "Tú";
    if (partnership.owner_id === myUserId) {
      return partnership.owner_display_name || "Tú";
    }
    return partnership.invitee_display_name || partnership.invitee_email.split("@")[0] || "Tú";
  }, [partnership, myUserId]);

  const today = todayISO();

  const myStats = useMemo(
    () => computeRoutineSummaries(myItems, myEntries, today, 7),
    [myItems, myEntries, today]
  );

  const partnerStats = useMemo(
    () => computeRoutineSummaries(partnerItems, partnerEntries, today, 7),
    [partnerItems, partnerEntries, today]
  );

  // Only compare partner-visible items for fair side-by-side shared rings
  const mySharedItems = useMemo(() => {
    const shared = myItems.filter((i) => i.share_with_partner !== false);
    return shared.length > 0 ? shared : myItems;
  }, [myItems]);

  const mySharedToday = useMemo(
    () => computeRoutineSummaries(mySharedItems, myEntries, today, 7).todaySummary,
    [mySharedItems, myEntries, today]
  );

  const sharedProgress = useMemo(
    () =>
      computeSharedStreakAnd14Days(
        mySharedItems,
        myEntries,
        partnerItems,
        partnerEntries,
        today
      ),
    [mySharedItems, myEntries, partnerItems, partnerEntries, today]
  );

  const partnerLastActivityAt = useMemo(() => {
    const timestamps: string[] = [];
    for (const e of partnerEntries) {
      if (e.updated_at && (e.status === "done" || e.status === "partial")) {
        timestamps.push(e.updated_at);
      }
    }
    for (const i of interactions) {
      if (partnerId && i.author_id === partnerId) {
        timestamps.push(i.created_at);
      }
    }
    if (timestamps.length === 0) return null;
    timestamps.sort((a, b) => b.localeCompare(a));
    return timestamps[0];
  }, [partnerEntries, interactions, partnerId]);

  const cycleMyItem = useCallback(
    async (date: string, item: RoutineItemRecord) => {
      if (!myUserId) return;
      const existing = myEntries.find((e) => e.date === date && e.item_key === item.item_key);
      const cur: ItemStatus = existing?.status ?? "pending";
      // 1-tap toggle: pending/partial/skipped -> done, done -> pending
      const next: ItemStatus = cur === "done" ? "pending" : "done";

      // Optimistic update
      const optimisticId = existing?.id ?? `opt-${date}-${item.item_key}`;
      setMyEntries((prev) => {
        const idx = prev.findIndex((e) => e.date === date && e.item_key === item.item_key);
        const row: DailyRoutineRecord = {
          id: optimisticId,
          user_id: myUserId,
          date,
          item_key: item.item_key,
          block: item.block,
          status: next,
          notes: existing?.notes ?? "",
          updated_at: new Date().toISOString(),
        };
        if (idx === -1) return [row, ...prev];
        const copy = [...prev];
        copy[idx] = row;
        return copy;
      });

      try {
        const saved = await upsertOwnRoutineStatus({
          userId: myUserId,
          date,
          itemKey: item.item_key,
          block: item.block,
          status: next,
          notes: existing?.notes ?? "",
        });
        setMyEntries((prev) =>
          prev.map((e) =>
            e.date === date && e.item_key === item.item_key ? saved : e
          )
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo guardar el check.");
        void reload();
      }
    },
    [myUserId, myEntries, reload]
  );

  const addMyItem = useCallback(
    async (block: RoutineBlock, label: string, description = "") => {
      if (!myUserId) return;
      const created = await createCustomRoutineItem({
        userId: myUserId,
        block,
        label,
        description,
        sortOrder: myItems.length + 1,
      });
      setMyItems((prev) => [...prev, created]);
    },
    [myUserId, myItems.length]
  );

  const editMyItem = useCallback(
    async (id: string, patch: { label?: string; description?: string; block?: RoutineBlock }) => {
      const updated = await updateCustomRoutineItem({ id, ...patch });
      setMyItems((prev) => prev.map((i) => (i.id === id ? updated : i)));
    },
    []
  );

  const removeMyItem = useCallback(async (id: string) => {
    await archiveRoutineItem(id);
    setMyItems((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const applyTemplate = useCallback(
    async (template: "five_pillars" | "general") => {
      if (!myUserId) return;
      const seeded = await seedRoutineTemplateForUser(myUserId, template);
      setMyItems((prev) => {
        const byKey = new Map(prev.map((i) => [i.item_key, i]));
        seeded.forEach((s) => byKey.set(s.item_key, s));
        return [...byKey.values()].sort((a, b) => a.sort_order - b.sort_order);
      });
    },
    [myUserId]
  );

  const applyStarterTemplate = useCallback(
    () => applyTemplate("general"),
    [applyTemplate]
  );

  const applyFivePillarsTemplate = useCallback(
    () => applyTemplate("five_pillars"),
    [applyTemplate]
  );

  const sendInteraction = useCallback(
    async (params: {
      targetUserId: string;
      date: string;
      kind: InteractionKind;
      body?: string;
      emoji?: string;
      itemKey?: string | null;
      itemLabel?: string;
    }) => {
      if (!partnership || !myUserId) return;

      // Prevent duplicate gentle nudges on the same item and day
      if (params.kind === "nudge") {
        const duplicate = interactions.some(
          (i) =>
            i.kind === "nudge" &&
            i.author_id === myUserId &&
            i.target_user_id === params.targetUserId &&
            i.date === params.date &&
            (i.item_key ?? null) === (params.itemKey ?? null)
        );
        if (duplicate) {
          throw new Error("Ya enviaste ánimo para este hábito hoy.");
        }
      }

      const created = await createRoutineInteraction({
        partnershipId: partnership.id,
        authorId: myUserId,
        targetUserId: params.targetUserId,
        date: params.date,
        itemKey: params.itemKey ?? null,
        kind: params.kind,
        body: params.body,
        emoji: params.emoji,
      });
      setInteractions((prev) => [created, ...prev]);

      if (params.kind !== "verify") {
        void notifyPartnerPush({
          kind: params.kind,
          partnershipId: partnership.id,
          targetUserId: params.targetUserId,
          itemLabel: params.itemLabel,
          body: params.body,
        });
      }
    },
    [partnership, myUserId, interactions]
  );

  const removeInteraction = useCallback(async (id: string) => {
    await deleteRoutineInteraction(id);
    setInteractions((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const toggleVerify = useCallback(
    async (params: {
      targetUserId: string;
      date: string;
      itemKey?: string | null;
      itemLabel?: string;
    }) => {
      if (!partnership || !myUserId) return;
      const keyNorm = params.itemKey ?? null;
      const existing = interactions.find(
        (i) =>
          i.kind === "verify" &&
          i.author_id === myUserId &&
          i.target_user_id === params.targetUserId &&
          i.date === params.date &&
          (i.item_key ?? null) === keyNorm
      );

      if (existing) {
        await deleteRoutineInteraction(existing.id);
        setInteractions((prev) => prev.filter((i) => i.id !== existing.id));
        return;
      }

      const body = params.itemLabel
        ? `OK verificado en «${params.itemLabel}»`
        : "OK verificado en la rutina del día";

      const created = await createRoutineInteraction({
        partnershipId: partnership.id,
        authorId: myUserId,
        targetUserId: params.targetUserId,
        date: params.date,
        itemKey: keyNorm,
        kind: "verify",
        emoji: "✅",
        body,
      });
      setInteractions((prev) => [created, ...prev]);

      void notifyPartnerPush({
        kind: "verify",
        partnershipId: partnership.id,
        targetUserId: params.targetUserId,
        itemLabel: params.itemLabel,
        body,
      });
    },
    [partnership, myUserId, interactions]
  );

  return {
    loading,
    error,
    reload,
    partnerId,
    partnerName,
    myName,
    myItems,
    myEntries,
    myStats,
    mySharedToday,
    partnerItems,
    partnerEntries,
    partnerStats,
    sharedProgress,
    partnerLastActivityAt,
    interactions,
    cycleMyItem,
    addMyItem,
    editMyItem,
    removeMyItem,
    applyStarterTemplate,
    applyFivePillarsTemplate,
    sendInteraction,
    toggleVerify,
    removeInteraction,
  };
}
