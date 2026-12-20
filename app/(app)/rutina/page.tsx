"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useData } from "@/lib/data-context";
import { todayISO, weekdayIndex } from "@/lib/plan-calendar";
import {
  BASE_ROUTINE_KEY_SET,
  BLOCK_ORDER,
  BLOCK_TITLES,
  MORNING_PILLAR_KEYS,
  allRoutineItemsFor,
  purposeForWeekday,
  type MorningPillarKey,
  type RoutineBlock,
} from "@/lib/seeds/content";
import type { ItemStatus, MorningRitualEntry } from "@/lib/types";
import { defaultMorningRitualConfig } from "@/lib/storage";
import { GlassCard, PageHeader, PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { ArchiveItem, ArchiveSection } from "@/components/ui/Archive";
import { useUndoToast } from "@/components/ui/UndoToast";
import { isAutoRoutineKey } from "@/lib/routine-sync";
import { purposeLabelFor, tradingEnabledFor } from "@/lib/purpose";
import { syncCustomRoutineItemNow, syncRoutineStatusNow } from "@/lib/supabase/cloud";
import { notifyPartnersPillarsCompleted } from "@/features/notifications/push-client";
import { OwnerAccompanimentView } from "@/features/routine-sharing/components/OwnerAccompanimentView";
import {
  fetchIncomingVerificationsForDate,
  subscribeIncomingVerifications,
  type IncomingVerificationSummary,
} from "@/features/routine-sharing/services/shared-routines-client";
import { MorningRitualPanel } from "@/features/morning-ritual/components/MorningRitualPanel";
import { MorningSanctuaryCard } from "@/features/morning-ritual/components/MorningSanctuaryCard";
import { AddHabitModal } from "@/features/morning-ritual/components/AddHabitModal";
import {
  evaluateMorningPillars,
  isSanctuaryDone,
} from "@/features/morning-ritual/progression";
import {
  Check,
  Circle,
  ListTodo,
  Minus,
  MoonStar,
  Plus,
  Sunrise,
  Trash2,
  Users,
} from "lucide-react";

const MORNING_PILLAR_SET = new Set<string>(MORNING_PILLAR_KEYS);

type RoutineTab = "pillars" | "habits" | "sanctuary" | "shared";

function RutinaPageContent() {
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const rawPilar = searchParams.get("pilar");

  const initialPillar: MorningPillarKey | null =
    rawPilar && MORNING_PILLAR_SET.has(rawPilar) ? (rawPilar as MorningPillarKey) : null;

  const [tab, setTab] = useState<RoutineTab>(() => {
    if (rawTab === "habitos" || rawTab === "habits") return "habits";
    if (rawTab === "entorno" || rawTab === "sanctuary") return "sanctuary";
    if (rawTab === "acompanamiento" || rawTab === "shared") return "shared";
    return "pillars";
  });

  const {
    data,
    user,
    ensureDayRoutines,
    setRoutineStatus,
    saveMorningRitual,
    updateMorningRitualConfig,
    addCustomRoutineItem,
    deleteCustomRoutineItem,
  } = useData();
  const { showToast } = useUndoToast();
  const [activePartnerCount, setActivePartnerCount] = useState(0);
  const [addModalOpen, setAddModalOpen] = useState(false);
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

  const allItems = useMemo(
    () => allRoutineItemsFor(data.custom_routine_items),
    [data.custom_routine_items]
  );

  const customByKey = useMemo(
    () => new Map((data.custom_routine_items ?? []).map((c) => [c.key, c])),
    [data.custom_routine_items]
  );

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

  const setItemStatusNow = useCallback(
    (key: string, next: ItemStatus) => {
      setRoutineStatus(date, key, next);
      const def = allItems.find((i) => i.key === key);
      if (def) {
        void syncRoutineStatusNow(date, key, def.block, next, byKey.get(key)?.notes ?? "");
      }
    },
    [allItems, byKey, date, setRoutineStatus]
  );

  const handleSetPillarStatus = useCallback(
    (key: MorningPillarKey, next: ItemStatus) => {
      const prevDoneCount = MORNING_PILLAR_KEYS.filter(
        (k) => byKey.get(k)?.status === "done"
      ).length;
      const wasDone = byKey.get(key)?.status === "done";
      setRoutineStatus(date, key, next);
      void syncRoutineStatusNow(date, key, "manana", next, byKey.get(key)?.notes ?? "");
      if (next === "done" && !wasDone && prevDoneCount === 4) {
        void notifyPartnersPillarsCompleted();
      }
    },
    [byKey, date, setRoutineStatus]
  );

  const handleSaveMorningEntry = useCallback(
    (next: MorningRitualEntry) => {
      const prevDoneCount = MORNING_PILLAR_KEYS.filter(
        (k) => byKey.get(k)?.status === "done"
      ).length;
      saveMorningRitual(next);
      const evals = evaluateMorningPillars(next);
      let newlyDone = 0;
      for (const key of MORNING_PILLAR_KEYS) {
        const curStatus = byKey.get(key)?.status ?? "pending";
        if (evals[key].status === "done" && curStatus !== "done" && curStatus !== "skipped") {
          newlyDone += 1;
          void syncRoutineStatusNow(date, key, "manana", "done", "");
        }
      }
      if (prevDoneCount < 5 && prevDoneCount + newlyDone >= 5) {
        void notifyPartnersPillarsCompleted();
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

  const handleAddHabit = useCallback(
    (input: {
      block: RoutineBlock;
      label: string;
      description: string;
      shareWithPartner: boolean;
    }) => {
      const created = addCustomRoutineItem(input);
      void syncCustomRoutineItemNow({
        itemKey: created.key,
        block: created.block,
        label: created.label,
        description: created.description,
        shareWithPartner: created.shareWithPartner,
        isActive: true,
      });
      setTab("habits");
    },
    [addCustomRoutineItem]
  );

  const handleDeleteHabit = useCallback(
    (key: string) => {
      const custom = customByKey.get(key);
      if (!custom) return;
      const previousEntry = byKey.get(custom.key);
      const previousStatus = previousEntry?.status;
      const previousNotes = previousEntry?.notes ?? "";

      deleteCustomRoutineItem(custom.id);
      void syncCustomRoutineItemNow({
        itemKey: custom.key,
        block: custom.block,
        label: custom.label,
        description: custom.description,
        shareWithPartner: false,
        isActive: false,
      });

      showToast({
        message: "Hábito eliminado",
        onUndo: () => {
          const restored = addCustomRoutineItem({
            block: custom.block,
            label: custom.label,
            description: custom.description,
            shareWithPartner: custom.shareWithPartner,
          });
          if (previousStatus && previousStatus !== "pending") {
            setRoutineStatus(date, restored.key, previousStatus, previousNotes);
            void syncRoutineStatusNow(
              date,
              restored.key,
              restored.block,
              previousStatus,
              previousNotes
            );
          }
          void syncCustomRoutineItemNow({
            itemKey: restored.key,
            block: restored.block,
            label: restored.label,
            description: restored.description,
            shareWithPartner: restored.shareWithPartner,
            isActive: true,
          });
        },
      });
    },
    [addCustomRoutineItem, byKey, customByKey, date, deleteCustomRoutineItem, setRoutineStatus, showToast]
  );

  const pillarsDone = MORNING_PILLAR_KEYS.filter((k) => {
    const s = byKey.get(k)?.status;
    return s === "done" || s === "partial";
  }).length;

  const otherItems = useMemo(
    () => allItems.filter((i) => !MORNING_PILLAR_SET.has(i.key)),
    [allItems]
  );

  const otherDone = otherItems.filter((i) => {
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
        const total = Math.max(v.total, allItems.length);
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
  }, [data.routines, allItems.length, ritualByDate]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Rutina del día"
        subtitle={`5 Pilares: ${pillarsDone}/5 · Opcionales: ${otherDone}/${otherItems.length} · Propósito: ${purposeDisplay}`}
        action={
          <PrimaryButton
            onClick={() => setAddModalOpen(true)}
            className="!py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Plus size={15} />
            Agregar hábito
          </PrimaryButton>
        }
      />

      {/* 4 focused tabs: accessible tablist */}
      <div
        role="tablist"
        aria-label="Secciones de rutina"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-2xl border border-line bg-surface-raised p-1"
      >
        <button
          id="rutina-tab-pillars"
          type="button"
          role="tab"
          aria-selected={tab === "pillars"}
          aria-controls="rutina-panel-pillars"
          onClick={() => setTab("pillars")}
          className={`flex min-h-11 items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium transition ${
            tab === "pillars"
              ? "bg-primary/22 text-ink border border-primary/45"
              : "text-muted hover:text-ink"
          }`}
        >
          <Sunrise size={14} className={tab === "pillars" ? "text-primary-bright" : ""} />
          <span>5 Pilares</span>
          <span className="text-[10px] opacity-80">({pillarsDone}/5)</span>
        </button>

        <button
          id="rutina-tab-habits"
          type="button"
          role="tab"
          aria-selected={tab === "habits"}
          aria-controls="rutina-panel-habits"
          onClick={() => setTab("habits")}
          className={`flex min-h-11 items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium transition ${
            tab === "habits"
              ? "bg-primary/22 text-ink border border-primary/45"
              : "text-muted hover:text-ink"
          }`}
        >
          <ListTodo size={14} className={tab === "habits" ? "text-primary-bright" : ""} />
          <span>Opcionales</span>
          <span className="text-[10px] opacity-80">
            ({otherDone}/{otherItems.length})
          </span>
        </button>

        <button
          id="rutina-tab-sanctuary"
          type="button"
          role="tab"
          aria-selected={tab === "sanctuary"}
          aria-controls="rutina-panel-sanctuary"
          onClick={() => setTab("sanctuary")}
          className={`flex min-h-11 items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium transition ${
            tab === "sanctuary"
              ? "bg-primary/22 text-ink border border-primary/45"
              : "text-muted hover:text-ink"
          }`}
        >
          <MoonStar size={14} className={tab === "sanctuary" ? "text-primary-bright" : ""} />
          <span>Entorno</span>
        </button>

        <button
          id="rutina-tab-shared"
          type="button"
          role="tab"
          aria-selected={tab === "shared"}
          aria-controls="rutina-panel-shared"
          onClick={() => setTab("shared")}
          className={`flex min-h-11 items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium transition ${
            tab === "shared"
              ? "bg-primary/22 text-ink border border-primary/45"
              : "text-muted hover:text-ink"
          }`}
        >
          <Users size={14} className={tab === "shared" ? "text-primary-bright" : ""} />
          <span>Acompañar</span>
          {activePartnerCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-primary/30 text-ink">
              {activePartnerCount}
            </span>
          )}
        </button>
      </div>

      {/* Tab 1: 5 morning ritual pillars */}
      {tab === "pillars" && (
        <div id="rutina-panel-pillars" role="tabpanel" aria-labelledby="rutina-tab-pillars">
          <MorningRitualPanel
            date={date}
            entry={todayMorningEntry}
            config={morningConfig}
            allRoutines={data.routines}
            allRituals={data.morning_rituals ?? []}
            routineStatusByKey={byKey}
            verifications={verifications}
            initialPillar={initialPillar}
            onSaveEntry={handleSaveMorningEntry}
            onUpdateConfig={updateMorningRitualConfig}
            onSetPillarStatus={handleSetPillarStatus}
            onOpenAccompaniment={() => setTab("shared")}
          />
        </div>
      )}

      {/* Tab 2: optional & custom habits + archive */}
      {tab === "habits" && (
        <div
          id="rutina-panel-habits"
          role="tabpanel"
          aria-labelledby="rutina-tab-habits"
          className="space-y-4"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap px-0.5">
            <p className="text-xs text-muted">
              <strong>Hábitos opcionales / complementarios:</strong> tu compromiso central son los 5 Pilares. Estos son opcionales (Palabra, verdades, lecturas, diario y cuerpo también se marcan solos).
            </p>
            <SecondaryButton
              onClick={() => setAddModalOpen(true)}
              className="!py-1.5 !px-3 text-xs inline-flex items-center gap-1"
            >
              <Plus size={13} />
              Nuevo hábito
            </SecondaryButton>
          </div>

          {BLOCK_ORDER.map((block: RoutineBlock) => {
            const blockItems = otherItems.filter((i) => i.block === block);
            if (blockItems.length === 0) return null;
            const title =
              block === "manana"
                ? "Mañana — Anclas espirituales y cuerpo"
                : BLOCK_TITLES[block];
            return (
              <GlassCard key={block} className="space-y-2">
                <h2 className="text-sm font-semibold text-ink tracking-wide">{title}</h2>
                <div className="space-y-2">
                  {blockItems.map((item) => {
                    const entry = byKey.get(item.key);
                    const status = entry?.status ?? "pending";
                    const isDone = status === "done";
                    const isPartial = status === "partial";
                    const auto = isAutoRoutineKey(item.key);
                    const isCustom = !BASE_ROUTINE_KEY_SET.has(item.key);

                    return (
                      <div
                        key={item.key}
                        className={`check-row justify-between items-center gap-2 ${
                          isDone ? "done" : isPartial ? "partial" : ""
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setItemStatusNow(item.key, isDone ? "pending" : "done")
                          }
                          className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                        >
                          <div className="mt-0.5">
                            <StatusIcon status={status} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-ink font-medium flex items-center gap-1.5 flex-wrap">
                              <span>{item.label}</span>
                              {auto && (
                                <span className="tag tag--accent !normal-case !tracking-normal !text-[10px]">
                                  Auto
                                </span>
                              )}
                              {isCustom && item.shareWithPartner && (
                                <span className="tag !normal-case !tracking-normal !text-[10px]">
                                  Compartido
                                </span>
                              )}
                            </p>
                            {item.description && (
                              <p className="text-xs text-subtle">{item.description}</p>
                            )}
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isDone && (
                            <button
                              type="button"
                              onClick={() =>
                                setItemStatusNow(
                                  item.key,
                                  isPartial ? "pending" : "partial"
                                )
                              }
                              title="Marcar avance parcial"
                              className={`inline-flex min-h-11 items-center justify-center px-3 py-1.5 rounded-lg text-xs border transition ${
                                isPartial
                                  ? "border-warning bg-warning/18 text-ink"
                                  : "border-line text-subtle hover:text-ink"
                              }`}
                            >
                              Parcial
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setItemStatusNow(item.key, isDone ? "pending" : "done")
                            }
                            className={`inline-flex min-h-11 items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border transition active:scale-95 ${
                              isDone
                                ? "border-primary-bright bg-primary/24 text-ink"
                                : "border-primary/45 bg-primary/12 text-ink hover:bg-primary/22"
                            }`}
                          >
                            <Check size={13} className={isDone ? "text-primary-bright" : ""} />
                            <span>{isDone ? "Hecho" : "Marcar"}</span>
                          </button>

                          {isCustom && (
                            <button
                              type="button"
                              onClick={() => handleDeleteHabit(item.key)}
                              title="Quitar hábito personalizado"
                              aria-label={`Eliminar hábito ${item.label}`}
                              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-line text-subtle hover:text-danger-text hover:bg-danger-soft transition"
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </GlassCard>
            );
          })}

          <p className="text-xs text-subtle px-0.5">
            Guardado automático: cada cambio se registra al instante en tu historial del día.
          </p>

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
        </div>
      )}

      {/* Tab 3: environment & commitment */}
      {tab === "sanctuary" && (
        <div id="rutina-panel-sanctuary" role="tabpanel" aria-labelledby="rutina-tab-sanctuary">
          <MorningSanctuaryCard
            date={date}
            entry={todayMorningEntry}
            config={morningConfig}
            defaultOpen
            onSaveEntry={handleSaveMorningEntry}
            onUpdateConfig={updateMorningRitualConfig}
            onOpenAccompaniment={() => setTab("shared")}
          />
        </div>
      )}

      {/* Tab 4: accompaniment partner */}
      {tab === "shared" && (
        <div id="rutina-panel-shared" role="tabpanel" aria-labelledby="rutina-tab-shared">
          <OwnerAccompanimentView onActiveCountChange={setActivePartnerCount} />
        </div>
      )}

      <AddHabitModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onAdd={handleAddHabit}
      />
    </div>
  );
}

function RutinaPageRouter() {
  const searchParams = useSearchParams();
  const routeKey = `${searchParams.get("tab") ?? ""}:${searchParams.get("pilar") ?? ""}`;
  return <RutinaPageContent key={routeKey} />;
}

export default function RutinaPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-muted">Cargando tu rutina…</div>
      }
    >
      <RutinaPageRouter />
    </Suspense>
  );
}

function StatusIcon({ status }: { status: ItemStatus }) {
  if (status === "done") return <Check className="text-primary-bright shrink-0" size={18} />;
  if (status === "partial") return <Minus className="text-warning shrink-0" size={18} />;
  return <Circle className="text-subtle shrink-0" size={18} />;
}
