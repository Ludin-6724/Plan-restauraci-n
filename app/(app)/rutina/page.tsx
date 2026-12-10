"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useData } from "@/lib/data-context";
import { todayISO, weekdayIndex } from "@/lib/plan-calendar";
import {
  BLOCK_ORDER,
  BLOCK_TITLES,
  MORNING_PILLAR_KEYS,
  ROUTINE_ITEMS,
  purposeForWeekday,
  type MorningPillarKey,
  type RoutineBlock,
} from "@/lib/seeds/content";
import type { ItemStatus, MorningRitualEntry } from "@/lib/types";
import { defaultMorningRitualConfig } from "@/lib/storage";
import { GlassCard, PageHeader, PrimaryButton } from "@/components/ui/Glass";
import { ArchiveItem, ArchiveSection, SaveBanner } from "@/components/ui/Archive";
import { usePersist } from "@/lib/use-persist";
import { isAutoRoutineKey } from "@/lib/routine-sync";
import { purposeLabelFor, tradingEnabledFor } from "@/lib/purpose";
import { syncRoutineStatusNow } from "@/lib/supabase/cloud";
import { OwnerAccompanimentView } from "@/features/routine-sharing/components/OwnerAccompanimentView";
import {
  fetchIncomingVerificationsForDate,
  subscribeIncomingVerifications,
  type IncomingVerificationSummary,
} from "@/features/routine-sharing/services/shared-routines-client";
import { MorningRitualPanel } from "@/features/morning-ritual/components/MorningRitualPanel";
import { MorningSanctuaryCard } from "@/features/morning-ritual/components/MorningSanctuaryCard";
import {
  evaluateMorningPillars,
  isSanctuaryDone,
} from "@/features/morning-ritual/progression";
import { Check, Circle, Minus, Link2, Users } from "lucide-react";

const CYCLE: ItemStatus[] = ["pending", "done", "partial", "skipped"];
const MORNING_PILLAR_SET = new Set<string>(MORNING_PILLAR_KEYS);

export default function RutinaPage() {
  const {
    data,
    user,
    ensureDayRoutines,
    setRoutineStatus,
    saveMorningRitual,
    updateMorningRitualConfig,
  } = useData();
  const { persist, msg, busy } = usePersist();
  const [tab, setTab] = useState<"mine" | "shared">("mine");
  const [activePartnerCount, setActivePartnerCount] = useState(0);
  const [verifications, setVerifications] = useState<IncomingVerificationSummary>({
    byItemKey: {},
    dayVerifiers: [],
  });
  const date = todayISO();
  const tradingEnabled = tradingEnabledFor(data.profile.settings);
  const dynLabel = purposeLabelFor(data.profile.settings);
  const purpose = purposeForWeekday(weekdayIndex(date), tradingEnabled);
  const purposeDisplay =
    purpose === "trading"
      ? "trading"
      : purpose === "light"
        ? "trabajo ligero"
        : purpose === "rest"
          ? "descanso"
          : dynLabel.toLowerCase();

  useEffect(() => {
    ensureDayRoutines(date);
  }, [date, ensureDayRoutines]);

  // Load & subscribe to partner OK verifications in real time
  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = async () => {
      const summary = await fetchIncomingVerificationsForDate(user.id, date);
      if (active) setVerifications(summary);
    };
    void load();
    const unsub = subscribeIncomingVerifications(user.id, () => {
      void load();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [user, date]);

  const byKey = useMemo(
    () => new Map(data.routines.filter((r) => r.date === date).map((r) => [r.item_key, r])),
    [data.routines, date]
  );

  const todayMorningEntry = useMemo(
    () => (data.morning_rituals ?? []).find((m) => m.date === date),
    [data.morning_rituals, date]
  );

  const morningConfig = useMemo(
    () => ({
      ...defaultMorningRitualConfig(),
      ...(data.morning_ritual_config ?? {}),
    }),
    [data.morning_ritual_config]
  );

  const cycle = (key: string) => {
    const cur = byKey.get(key)?.status ?? "pending";
    const next = CYCLE[(CYCLE.indexOf(cur) + 1) % CYCLE.length];
    setRoutineStatus(date, key, next);
    const def = ROUTINE_ITEMS.find((i) => i.key === key);
    if (def) {
      void syncRoutineStatusNow(date, key, def.block, next, byKey.get(key)?.notes ?? "");
    }
  };

  const handleManualTogglePillar = useCallback(
    (key: MorningPillarKey) => {
      const cur = byKey.get(key)?.status ?? "pending";
      const next: ItemStatus = cur === "done" ? "pending" : "done";
      setRoutineStatus(date, key, next);
      void syncRoutineStatusNow(date, key, "manana", next, byKey.get(key)?.notes ?? "");
    },
    [byKey, date, setRoutineStatus]
  );

  const handleSaveMorningEntry = useCallback(
    (next: MorningRitualEntry) => {
      saveMorningRitual(next);
      // Mirror newly completed pillars immediately to daily_routines for live partner visibility
      const evals = evaluateMorningPillars(next);
      for (const key of MORNING_PILLAR_KEYS) {
        const curStatus = byKey.get(key)?.status ?? "pending";
        if (evals[key].status === "done" && curStatus !== "done" && curStatus !== "skipped") {
          void syncRoutineStatusNow(date, key, "manana", "done", "");
        }
      }
      if (isSanctuaryDone(next)) {
        const curSanctuary = byKey.get("santuario_nocturno")?.status ?? "pending";
        if (curSanctuary !== "done" && curSanctuary !== "skipped") {
          void syncRoutineStatusNow(date, "santuario_nocturno", "noche", "done", "");
        }
      }
    },
    [byKey, date, saveMorningRitual]
  );

  const done = ROUTINE_ITEMS.filter((i) => {
    const s = byKey.get(i.key)?.status;
    return s === "done" || s === "partial";
  }).length;

  const ritualByDate = useMemo(() => {
    const map = new Map<string, MorningRitualEntry>();
    for (const m of data.morning_rituals ?? []) {
      map.set(m.date, m);
    }
    return map;
  }, [data.morning_rituals]);

  const dayArchive = useMemo(() => {
    const byDate = new Map<string, { done: number; total: number }>();
    for (const r of data.routines) {
      const cur = byDate.get(r.date) ?? { done: 0, total: 0 };
      cur.total += 1;
      if (r.status === "done" || r.status === "partial") cur.done += 1;
      byDate.set(r.date, cur);
    }
    return [...byDate.entries()]
      .map(([d, v]) => {
        const total = Math.max(v.total, ROUTINE_ITEMS.length);
        const ritual = ritualByDate.get(d);
        const summaryParts: string[] = [];
        if (ritual?.p5_declaration?.trim()) {
          summaryParts.push(`Identidad: «Hoy elijo ser ${ritual.p5_declaration.trim()}»`);
        }
        const actions = (ritual?.p4_actions ?? []).filter((a) => a.action.trim());
        if (actions.length > 0) {
          summaryParts.push(
            `Acciones: ${actions.map((a) => `${a.time ? `[${a.time}] ` : ""}${a.action.trim()}`).join(" · ")}`
          );
        }
        const gratCount = (ritual?.p2_gratitudes ?? []).filter((g) => g.trim()).length;
        if (gratCount > 0) {
          summaryParts.push(`Gratitudes específicas: ${gratCount}`);
        }
        return {
          date: d,
          done: v.done,
          total,
          pct: Math.round((v.done / total) * 100),
          body: summaryParts.length > 0 ? summaryParts.join("\n") : undefined,
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data.routines, ritualByDate]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Rutina del día"
        subtitle={`${done}/${ROUTINE_ITEMS.length} · Propósito: ${purposeDisplay}`}
      />

      <div className="inline-flex rounded-2xl border border-line bg-surface-raised p-1 gap-1">
        <button
          type="button"
          onClick={() => setTab("mine")}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition ${
            tab === "mine"
              ? "bg-primary/22 text-ink border border-primary/40"
              : "text-muted hover:text-ink"
          }`}
        >
          Mi rutina
        </button>
        <button
          type="button"
          onClick={() => setTab("shared")}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition inline-flex items-center gap-1.5 ${
            tab === "shared"
              ? "bg-primary/22 text-ink border border-primary/40"
              : "text-muted hover:text-ink"
          }`}
        >
          <Users size={13} />
          Acompañamiento
          {activePartnerCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-primary/30 text-ink">
              {activePartnerCount}
            </span>
          )}
        </button>
      </div>

      {tab === "shared" ? (
        <OwnerAccompanimentView onActiveCountChange={setActivePartnerCount} />
      ) : (
        <>
          {/* 1. Los 5 Pilares del Ritual Matutino (interactivo + compartido con acompañante) */}
          <MorningRitualPanel
            date={date}
            entry={todayMorningEntry}
            config={morningConfig}
            allRoutines={data.routines}
            allRituals={data.morning_rituals ?? []}
            routineStatusByKey={byKey}
            verifications={verifications}
            onSaveEntry={handleSaveMorningEntry}
            onUpdateConfig={updateMorningRitualConfig}
            onManualTogglePillar={handleManualTogglePillar}
          />

          {/* 2. Preparación del entorno, Carta del Yo futuro y Compromiso de 30 días */}
          <MorningSanctuaryCard
            date={date}
            entry={todayMorningEntry}
            config={morningConfig}
            onSaveEntry={handleSaveMorningEntry}
            onUpdateConfig={updateMorningRitualConfig}
            onOpenAccompaniment={() => setTab("shared")}
          />

          {/* 3. Anclas privadas de Bosque (no visibles para el acompañante) */}
          <GlassCard className="space-y-2 !py-3">
            <p className="text-sm text-ink flex items-start gap-2">
              <Link2 size={16} className="text-primary-bright shrink-0 mt-0.5" />
              <span>
                <strong>Anclas privadas de Bosque:</strong> Palabra, verdades, lecturas, diario,
                cuerpo, software o trading se marcan solos al registrarlos. Toca un ítem para
                ciclar: hecho → parcial → omitido.
              </span>
            </p>
          </GlassCard>

          {BLOCK_ORDER.map((block: RoutineBlock) => {
            const blockItems = ROUTINE_ITEMS.filter(
              (i) => i.block === block && !MORNING_PILLAR_SET.has(i.key)
            );
            if (blockItems.length === 0) return null;
            const title =
              block === "manana"
                ? "Mañana — Anclas espirituales y cuerpo"
                : BLOCK_TITLES[block];
            return (
              <GlassCard key={block} className="space-y-2">
                <h2 className="text-sm font-semibold text-ink tracking-wide">{title}</h2>
                <div className="space-y-1">
                  {blockItems.map((item) => {
                    const entry = byKey.get(item.key);
                    const status = entry?.status ?? "pending";
                    const auto = isAutoRoutineKey(item.key);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        className={`check-row w-full text-left ${status === "done" ? "done" : status === "partial" ? "partial" : ""}`}
                        onClick={() => cycle(item.key)}
                      >
                        <StatusIcon status={status} />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-ink font-medium flex items-center gap-2 flex-wrap">
                            {item.label}
                            {auto && (
                              <span className="tag tag--accent !normal-case !tracking-normal">
                                Auto
                              </span>
                            )}
                          </p>
                          {item.description && (
                            <p className="text-xs text-subtle">{item.description}</p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </GlassCard>
            );
          })}

          <PrimaryButton
            disabled={busy}
            onClick={() =>
              void persist(() => undefined, "Rutina de hoy confirmada y archivada en la nube.")
            }
          >
            {busy ? "Guardando…" : "Confirmar y archivar rutina de hoy"}
          </PrimaryButton>
          <SaveBanner msg={msg} busy={busy} />

          <ArchiveSection title="Archivo de rutinas (por día)" count={dayArchive.length}>
            {dayArchive.map((d) => (
              <ArchiveItem
                key={d.date}
                date={d.date}
                title={`${d.done}/${d.total} · ${d.pct}%`}
                body={d.body}
                badge={d.pct >= 80 ? "Sólido" : d.pct >= 40 ? "Parcial" : "Bajo"}
              />
            ))}
          </ArchiveSection>
        </>
      )}
    </div>
  );
}

function StatusIcon({ status }: { status: ItemStatus }) {
  if (status === "done") return <Check className="text-primary-bright shrink-0" size={20} />;
  if (status === "partial") return <Minus className="text-warning shrink-0" size={20} />;
  if (status === "skipped") return <Circle className="text-subtle shrink-0 opacity-40" size={20} />;
  return <Circle className="text-subtle shrink-0" size={20} />;
}
