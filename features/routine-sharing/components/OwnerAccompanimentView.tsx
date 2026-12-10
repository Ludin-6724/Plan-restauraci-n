"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useData } from "@/lib/data-context";
import { todayISO } from "@/lib/plan-calendar";
import { GlassCard } from "@/components/ui/Glass";
import { ArrowUpRight, Radio } from "lucide-react";
import type { RoutineInvitation } from "../types";
import { useSharedPartnership } from "../hooks/useSharedPartnership";
import { InvitePartnerPanel } from "./InvitePartnerPanel";
import { PartnerRoutineViewer } from "./PartnerRoutineViewer";
import { AccountabilityFeed } from "./AccountabilityFeed";
import { SharedProgressHero } from "./SharedProgressHero";
import { PushToggleCard } from "@/features/notifications/components/PushToggleCard";

export function OwnerAccompanimentView({
  onActiveCountChange,
}: {
  onActiveCountChange?: (count: number) => void;
}) {
  const { data, user } = useData();
  const [sent, setSent] = useState<RoutineInvitation[]>([]);
  const [received, setReceived] = useState<RoutineInvitation[]>([]);
  const [origin, setOrigin] = useState("");
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(() => todayISO());
  const [loadedForUserId, setLoadedForUserId] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch("/api/routines/invitations", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as {
        sent?: RoutineInvitation[];
        received?: RoutineInvitation[];
        origin?: string;
        smtpConfigured?: boolean;
      };
      const sentList = json.sent ?? [];
      const recList = json.received ?? [];
      setSent(sentList);
      setReceived(recList);
      setOrigin(json.origin || window.location.origin);
      setSmtpConfigured(Boolean(json.smtpConfigured));

      const activeSent = sentList.filter((i) => i.status === "accepted" && !i.revoked_at);
      onActiveCountChange?.(activeSent.length);

      setSelectedId((prev) => {
        if (prev && activeSent.some((a) => a.id === prev)) return prev;
        return activeSent[0]?.id ?? null;
      });
    } finally {
      setLoadedForUserId(user.id);
    }
  }, [user, onActiveCountChange]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/routines/invitations", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as {
          sent?: RoutineInvitation[];
          received?: RoutineInvitation[];
          origin?: string;
          smtpConfigured?: boolean;
        };
        if (cancelled) return;
        const sentList = json.sent ?? [];
        const recList = json.received ?? [];
        setSent(sentList);
        setReceived(recList);
        setOrigin(json.origin || window.location.origin);
        setSmtpConfigured(Boolean(json.smtpConfigured));

        const activeSent = sentList.filter((i) => i.status === "accepted" && !i.revoked_at);
        onActiveCountChange?.(activeSent.length);
        setSelectedId((prev) => {
          if (prev && activeSent.some((a) => a.id === prev)) return prev;
          return activeSent[0]?.id ?? null;
        });
      } finally {
        if (!cancelled) setLoadedForUserId(user.id);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, onActiveCountChange]);

  const loading = Boolean(user) && loadedForUserId !== user?.id;

  const selectedPartnership = useMemo(
    () =>
      sent.find(
        (i) => i.id === selectedId && i.status === "accepted" && !i.revoked_at
      ) ?? null,
    [sent, selectedId]
  );

  const shared = useSharedPartnership(selectedPartnership, user?.id ?? null);

  if (!user) {
    return (
      <GlassCard>
        <p className="text-sm text-muted">
          Inicia sesión para invitar a un acompañante por correo y sincronizar rutinas en vivo.
        </p>
      </GlassCard>
    );
  }

  return (
    <div className="space-y-5">
      <PushToggleCard compact />

      <InvitePartnerPanel
        ownerDisplayName={data.profile.name || user.email?.split("@")[0] || ""}
        sentInvitations={sent}
        origin={origin}
        smtpConfigured={smtpConfigured}
        selectedPartnershipId={selectedId}
        onSelectPartnership={setSelectedId}
        onRefreshList={loadList}
      />

      {received.length > 0 && (
        <GlassCard className="space-y-2">
          <h3 className="text-sm font-semibold text-ink">
            Invitaciones que tú aceptaste
          </h3>
          <div className="space-y-1.5">
            {received.map((inv) => (
              <Link
                key={inv.id}
                href={`/acompanar/${inv.token}`}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-line bg-surface-raised hover:border-primary-bright/60 transition"
              >
                <span className="text-sm text-ink">
                  Rutina de <strong>{inv.owner_display_name || "Acompañante"}</strong>
                </span>
                <ArrowUpRight size={15} className="text-primary-bright" />
              </Link>
            ))}
          </div>
        </GlassCard>
      )}

      {loading && (
        <p className="text-xs text-subtle">Cargando acompañamientos…</p>
      )}

      {selectedPartnership && user && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <p className="text-xs text-primary-bright font-medium flex items-center gap-1.5">
              <Radio size={12} /> En vivo con {shared.partnerName}
            </p>
            <span className="text-xs text-subtle">
              Hoy {shared.partnerName}: {shared.partnerStats.todaySummary.pct}%
            </span>
          </div>

          <SharedProgressHero
            myName={data.profile.name || "Tú"}
            partnerName={shared.partnerName}
            myToday={shared.mySharedToday}
            partnerToday={shared.partnerStats.todaySummary}
            days14={shared.sharedProgress.days14}
            sharedStreak={shared.sharedProgress.sharedStreak}
            bothCount14={shared.sharedProgress.bothCount14}
            partnerLastActivityAt={shared.partnerLastActivityAt}
            onSelectDate={setSelectedDate}
          />

          <PartnerRoutineViewer
            myUserId={user.id}
            partnerName={shared.partnerName}
            partnerUserId={shared.partnerId}
            items={shared.partnerItems}
            entries={shared.partnerEntries}
            week={shared.partnerStats.week}
            streak={shared.partnerStats.streak}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            interactions={shared.interactions}
            onInteract={shared.sendInteraction}
            onToggleVerify={shared.toggleVerify}
          />

          <AccountabilityFeed
            myUserId={user.id}
            myName={data.profile.name || shared.myName}
            partnerUserId={shared.partnerId}
            partnerName={shared.partnerName}
            selectedDate={selectedDate}
            interactions={shared.interactions}
            allItems={[...shared.myItems, ...shared.partnerItems]}
            onSend={shared.sendInteraction}
            onDelete={shared.removeInteraction}
          />
        </div>
      )}
    </div>
  );
}
