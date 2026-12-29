"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  createInitialData,
  defaultFitnessProfile,
  exportDataJson,
  freshUserData,
  importDataJson,
  loadData,
  migrateData,
  normalizeFitnessProfile,
  resetAllData,
  saveData,
  uid,
} from "./storage";
import type {
  AppData,
  BodyMetricEntry,
  Book,
  BookNote,
  BookNoteKind,
  BookStatus,
  ChainProgressionState,
  CustomRoutineItem,
  ExerciseLog,
  FitnessProfile,
  FitnessRaceGoal,
  HolinessLog,
  ItemStatus,
  JournalEntry,
  MorningRitualConfig,
  MorningRitualEntry,
  MovementChainId,
  PanicEpisode,
  Profile,
  ReadingLog,
  ReadingProgress,
  RoutineEntry,
  ScriptureLog,
  SoftwareSession,
  SoftwareWeekly,
  TradingEntry,
  TradingRules,
  Truth,
  TruthSession,
  StudyNote,
  VerseMark,
  SermonIdea,
  WeeklyBoardCell,
} from "./types";
import type { RoutineBlock } from "./seeds/content";
import { allRoutineItemsFor } from "./seeds/content";
import { todayISO, weekStartISO } from "./plan-calendar";
import { applyDerivedSync } from "./derived-sync";
import { markScriptureStudiedIn } from "@/features/palabra/utils/study-progress";
import { applyPackToData, type ContentPackId } from "./packs";
import {
  deleteBookCascadeNow,
  deleteModuleRowNow,
  pullAuthoritativeActivities,
  pullCloudDataSmart,
  pushCloudData,
  syncCustomRoutineItemNow,
  type PullCloudSmartResult,
} from "./supabase/cloud";
import {
  getSession,
  getUserWithStatus,
  onAuthChange,
} from "./supabase/auth";
import { withTimeout } from "./boot-resilience";
import { isFinanceHost } from "./pwa/host-manifest";
import type { User } from "@supabase/supabase-js";

export type CloudSyncStatus = "idle" | "syncing" | "saved" | "error" | "offline";

interface DataContextValue {
  data: AppData;
  ready: boolean;
  user: User | null;
  updateProfile: (patch: Partial<Profile> | ((p: Profile) => Profile)) => void;
  updateSettings: (patch: Partial<Profile["settings"]>) => void;
  setRoutineStatus: (date: string, itemKey: string, status: ItemStatus, notes?: string) => void;
  ensureDayRoutines: (date: string) => void;
  saveMorningRitual: (entry: MorningRitualEntry) => void;
  updateMorningRitualConfig: (patch: Partial<MorningRitualConfig>) => void;
  addCustomRoutineItem: (input: {
    block: RoutineBlock;
    label: string;
    description?: string;
    shareWithPartner?: boolean;
  }) => CustomRoutineItem;
  updateCustomRoutineItem: (
    id: string,
    patch: Partial<Pick<CustomRoutineItem, "label" | "description" | "block" | "shareWithPartner" | "active">>
  ) => void;
  deleteCustomRoutineItem: (id: string) => void;
  toggleTruthActive: (id: string) => void;
  addCustomTruth: (text: string, block: Truth["block"]) => void;
  updateTruth: (id: string, text: string) => void;
  deleteTruth: (id: string) => void;
  logTruthSession: (slot: TruthSession["slot"], truthIds: string[], reps: number) => void;
  saveScripture: (log: Omit<ScriptureLog, "id"> & { id?: string }) => void;
  addPanicEpisode: (ep: Omit<PanicEpisode, "id">) => void;
  updatePanicEpisode: (id: string, patch: Partial<PanicEpisode>) => void;
  deletePanicEpisode: (id: string) => void;
  saveJournal: (entry: Omit<JournalEntry, "id"> & { id?: string }) => string;
  toggleJournalPin: (date: string) => void;
  deleteJournalEntry: (id: string) => void;
  restoreJournalEntry: (entry: JournalEntry) => void;
  addHolinessLine: (text: string) => void;
  removeHolinessLine: (id: string) => void;
  addHolinessLog: (log: Omit<HolinessLog, "id">) => void;
  addExercise: (log: Omit<ExerciseLog, "id">) => void;
  updateExercise: (id: string, patch: Partial<Omit<ExerciseLog, "id">>) => void;
  deleteExercise: (id: string) => void;
  updateFitnessProfile: (patch: Partial<FitnessProfile>) => void;
  updateExerciseProgression: (
    chainId: MovementChainId,
    patch: Partial<Omit<ChainProgressionState, "updated_at">>
  ) => void;
  addBodyMetric: (entry: Omit<BodyMetricEntry, "id">) => string;
  deleteBodyMetric: (id: string) => void;
  upsertRaceGoal: (
    goal: Omit<FitnessRaceGoal, "id" | "created_at" | "updated_at"> & { id?: string }
  ) => FitnessRaceGoal;
  deleteRaceGoal: (id: string) => void;
  addSoftwareSession: (s: Omit<SoftwareSession, "id">) => void;
  saveSoftwareWeekly: (w: Omit<SoftwareWeekly, "id"> & { id?: string }) => void;
  updateTradingRules: (rules: TradingRules) => void;
  addTradingEntry: (e: Omit<TradingEntry, "id">) => void;
  deleteTradingEntry: (id: string) => void;
  updateReading: (book: ReadingProgress["book_key"], patch: Partial<ReadingProgress>) => void;
  addBook: (title: string, author?: string) => string;
  updateBook: (id: string, patch: Partial<Book>) => void;
  deleteBook: (id: string) => void;
  restoreBook: (book: Book, notes: BookNote[], logs: ReadingLog[]) => void;
  addBookNote: (
    bookId: string,
    input:
      | string
      | {
          content: string;
          title?: string;
          kind?: BookNoteKind;
          location?: string;
          pinned?: boolean;
        }
  ) => string;
  updateBookNote: (
    id: string,
    patch: Partial<Pick<BookNote, "content" | "title" | "kind" | "location" | "pinned">>
  ) => void;
  deleteBookNote: (id: string) => void;
  restoreBookNote: (note: BookNote) => void;
  saveStudyNote: (bookKey: string, chapter: number, content: string) => void;
  saveVerseMark: (mark: Omit<VerseMark, "id" | "created_at"> & { id?: string }) => void;
  deleteVerseMark: (id: string) => void;
  /** Marks the date as "Palabra done" without overwriting an existing daily phrase. */
  markScriptureStudied: (date: string, passageKey: string) => void;
  saveSermonIdea: (
    idea: Omit<SermonIdea, "id" | "created_at" | "updated_at"> & { id?: string }
  ) => string;
  deleteSermonIdea: (id: string) => void;
  restoreSermonIdea: (idea: SermonIdea) => void;
  addReadingLog: (log: Omit<ReadingLog, "id">) => void;
  deleteReadingLog: (id: string) => void;
  restoreReadingLog: (log: ReadingLog) => void;
  setBoardCell: (weekStart: string, day: string, pillar: string, checked: boolean, panicScore?: number | null) => void;
  toggleMilestone: (phase: number, key: string) => void;
  exportJson: () => string;
  importJson: (json: string) => void;
  resetAll: () => void;
  completeOnboarding: (
    name: string,
    planStart: string,
    packId?: string,
    focus?: { areas: string[]; primary: string; note: string },
    manual?: {
      truths: { text: string; block: Truth["block"] }[];
      seasonPhrase?: string;
      books?: { title: string; author: string }[];
      purposeLabel?: string;
      tradingEnabled?: boolean;
    }
  ) => void;
  forceSync: () => Promise<void>;
  refreshFromCloud: () => Promise<void>;
  refreshScores: () => void;
}

const DataContext = createContext<DataContextValue | null>(null);
const CloudStatusContext = createContext<CloudSyncStatus>("offline");

/** Colecciones que applyDerivedSync lee: si ninguna cambió de referencia, se omite. */
const DERIVED_INPUT_KEYS = [
  "routines",
  "morning_rituals",
  "custom_routine_items",
  "weekly_board",
  "phase_milestones",
  "scripture_logs",
  "truth_sessions",
  "journal_entries",
  "exercise_logs",
  "software_sessions",
  "trading_entries",
  "books",
  "book_notes",
  "reading_logs",
] as const;

function derivedInputsChanged(a: AppData, b: AppData): boolean {
  return DERIVED_INPUT_KEYS.some((k) => a[k] !== b[k]);
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>("offline");
  const syncTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const idleHydrateCancel = React.useRef<(() => void) | null>(null);
  const hydrated = React.useRef(false);

  const dataRef = React.useRef<AppData | null>(null);
  const userIdRef = React.useRef<string | null>(null);
  const hydrateSeqRef = React.useRef(0);
  /** Último día para el que corrió applyDerivedSync (rollover de día). */
  const lastDerivedDate = React.useRef<string>("");
  const persistTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAuthId = React.useRef<string | null>(null);

  /** Persistencia diferida: por userId (no mezclar cuentas en el mismo navegador). */
  const schedulePersist = useCallback((next: AppData) => {
    if (persistTimer.current) clearTimeout(persistTimer.current);
    if (syncTimer.current) clearTimeout(syncTimer.current);

    // Capturar dueño al programar: si cambia la sesión, no escribir en la cuenta nueva
    const scheduledForUserId = userIdRef.current;
    const payload: AppData = {
      ...next,
      owner_user_id: scheduledForUserId ?? next.owner_user_id ?? null,
    };

    persistTimer.current = setTimeout(() => {
      // Solo si sigue siendo la misma cuenta
      if (userIdRef.current !== scheduledForUserId) return;
      try {
        saveData(payload, scheduledForUserId);
      } catch {
        /* quota */
      }
    }, 300);

    // Solo subir a la nube si hay sesión, es la misma cuenta y el plan ya pasó onboarding
    syncTimer.current = setTimeout(() => {
      if (!scheduledForUserId) return;
      if (userIdRef.current !== scheduledForUserId) return;
      if (!payload.profile.onboarding_done) return;
      setCloudStatus("syncing");
      void pushCloudData(payload).then((r) => {
        // Ignorar resultado si ya cambió de usuario
        if (userIdRef.current !== scheduledForUserId) return;
        setCloudStatus(r.ok ? "saved" : "error");
      });
    }, 2000);
  }, []);

  /**
   * Carga el plan de UN user:
   * 1) Pinta al instante desde localStorage (solo datos de este user)
   * 2) La nube llega en segundo plano y reconcilia (nube gana si existe)
   * 3) Si no hay nada → fresco + onboarding (nunca el plan de otro correo)
   */
  const hydrateForUser = useCallback(async (uid: string, seq: number) => {
    // Quitar del UI el plan del usuario anterior de inmediato
    if (persistTimer.current) clearTimeout(persistTimer.current);
    if (syncTimer.current) clearTimeout(syncTimer.current);
    if (idleHydrateCancel.current) {
      idleHydrateCancel.current();
      idleHydrateCancel.current = null;
    }

    userIdRef.current = uid;
    hydrated.current = false;

    const isStale = () =>
      hydrateSeqRef.current !== seq || userIdRef.current !== uid;

    const isDedicatedFinanceHost =
      typeof window !== "undefined" && isFinanceHost(window.location.host);
    const isFinanceSurfaceClient =
      isDedicatedFinanceHost ||
      (typeof window !== "undefined" &&
        (window.location.pathname === "/finanzas" ||
          window.location.pathname.startsWith("/finanzas/")));

    // Dedicated Colibrí Finanzas hosts never use Bosque's localStorage engine or app_snapshots.
    if (isDedicatedFinanceHost) {
      const quickBase = { ...freshUserData(uid), owner_user_id: uid };
      dataRef.current = quickBase;
      setData(quickBase);
      hydrated.current = true;
      setCloudStatus("saved");
      return;
    }

    // 1) Pintado instantáneo desde local (solo si es de este user y ya tiene plan)
    //    En superficies Colibrí Finanzas no bloqueamos el primer pintado esperando el snapshot de Bosque.
    const localRaw = loadData(uid, { claimLegacy: true });
    const localOwned =
      localRaw.owner_user_id && localRaw.owner_user_id !== uid ? null : localRaw;
    const hasLocalPlan = !!localOwned && localOwned.profile.onboarding_done;

    let painted: AppData | null = null;
    if (hasLocalPlan && localOwned) {
      painted = applyDerivedSync({ ...localOwned, owner_user_id: uid }, todayISO());
      dataRef.current = painted;
      setData(painted);
      // La UI ya puede trabajar mientras la nube reconcilia en tiempo ocioso
      hydrated.current = true;
      setCloudStatus("saved");
    } else if (isFinanceSurfaceClient) {
      const quickBase = { ...(localOwned ?? freshUserData(uid)), owner_user_id: uid };
      painted = quickBase;
      dataRef.current = quickBase;
      setData(quickBase);
      hydrated.current = true;
      setCloudStatus("saved");
    } else {
      dataRef.current = null;
      setData(null);
      setCloudStatus("syncing");
    }

    const runCloudReconcile = async (isWarmBoot: boolean) => {
      if (isStale()) return;
      try {
        const pullPromise = pullCloudDataSmart(
          isWarmBoot ? { skipIfUnchangedWithinMs: 60_000 } : undefined
        );
        // Bound cold-boot cloud reconciliation to 10s so a stalled network never traps `ready = false`.
        const pullRes: PullCloudSmartResult = isWarmBoot
          ? await pullPromise
          : (await withTimeout<PullCloudSmartResult>(pullPromise, 10_000, { status: "error" })).value;
        // Si cambió de cuenta mientras esperábamos la red, abortar
        if (isStale()) return;

        if (pullRes.status === "unchanged") {
          setCloudStatus("saved");
          hydrated.current = true;
          return;
        }

        const remote = pullRes.status === "updated" ? pullRes.data : null;

        // Si el usuario editó algo mientras llegaba la nube, no pisar sus cambios
        // (el sync normal ya los subirá)
        const dirty = painted != null && dataRef.current !== painted;

        if (remote) {
          const migrated = migrateData(remote);
          // Defensa extra: si el snapshot trae dueño distinto, no usarlo
          if (migrated.owner_user_id && migrated.owner_user_id !== uid) {
            if (!dirty) {
              const fresh = applyDerivedSync(freshUserData(uid), todayISO());
              dataRef.current = fresh;
              setData(fresh);
              saveData(fresh, uid);
            }
            setCloudStatus("saved");
            hydrated.current = true;
            return;
          }
          const merged = applyDerivedSync(
            { ...migrated, owner_user_id: uid },
            todayISO()
          );
          if (!dirty) {
            dataRef.current = merged;
            setData(merged);
            saveData(merged, uid);
          }
          setCloudStatus("saved");
          hydrated.current = true;
          return;
        }

        if (pullRes.status === "error") {
          if (painted) {
            setCloudStatus("offline");
            return;
          }
          setCloudStatus("error");
          const fallback = applyDerivedSync(freshUserData(uid), todayISO());
          dataRef.current = fallback;
          setData(fallback);
          hydrated.current = true;
          return;
        }

        // Sin snapshot en nube
        if (!painted) {
          // local SOLO de este userId (claimLegacy ya corrió en loadData)
          let local = localOwned ?? freshUserData(uid);
          local = applyDerivedSync({ ...local, owner_user_id: uid }, todayISO());
          dataRef.current = local;
          setData(local);
          saveData(local, uid);
          // Solo subir si YA completó onboarding en ESTE dispositivo para ESTA cuenta
          if (local.profile.onboarding_done) {
            void pushCloudData(local).then((r) => {
              if (isStale()) return;
              setCloudStatus(r.ok ? "saved" : "error");
            });
          } else {
            setCloudStatus("saved");
          }
          hydrated.current = true;
          return;
        }

        // Pintado desde local y nube vacía → subir el plan local (como antes)
        void pushCloudData(dataRef.current ?? painted).then((r) => {
          if (isStale()) return;
          setCloudStatus(r.ok ? "saved" : "error");
        });
        hydrated.current = true;
      } catch {
        if (isStale()) return;
        if (painted) {
          // Ya hay UI con datos locales: solo marcar la nube como no disponible
          setCloudStatus("offline");
          return;
        }
        setCloudStatus("error");
        const fallback = applyDerivedSync(freshUserData(uid), todayISO());
        dataRef.current = fallback;
        setData(fallback);
        hydrated.current = true;
      }
    };

    // On warm boot (UI already painted from localStorage), defer the multi-table cloud sync
    // until the browser is idle so Dashboard / Calendar / Finance render without contention.
    if (painted && typeof window !== "undefined") {
      const w = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (w.requestIdleCallback) {
        const idleId = w.requestIdleCallback(
          () => {
            idleHydrateCancel.current = null;
            void runCloudReconcile(true);
          },
          { timeout: 1800 }
        );
        idleHydrateCancel.current = () => w.cancelIdleCallback?.(idleId);
      } else {
        const timerId = window.setTimeout(() => {
          idleHydrateCancel.current = null;
          void runCloudReconcile(true);
        }, 1200);
        idleHydrateCancel.current = () => window.clearTimeout(timerId);
      }
      return;
    }

    await runCloudReconcile(false);
  }, []);

  // Auth bootstrap + strictly synchronous onAuthStateChange listener (never awaits DB inside callback).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      // 1) Fast bounded local session check so localStorage + SaasSessionProvider unblock immediately.
      const localSession = await getSession(6_000).catch(() => null);
      if (cancelled) return;
      const localUser = localSession?.user ?? null;

      if (localUser) {
        lastAuthId.current = localUser.id;
        userIdRef.current = localUser.id;
        setUser(localUser);
        setAuthResolved(true);

        // 2) Background authoritative verification with Supabase Auth (bounded timeout).
        //    Only revert to guest on confirmed revocation; network errors/timeouts keep local session.
        const verification = await getUserWithStatus(6_000);
        if (cancelled || verification.networkError) return;
        if (!verification.user) {
          lastAuthId.current = null;
          userIdRef.current = null;
          setUser(null);
        } else {
          lastAuthId.current = verification.user.id;
          userIdRef.current = verification.user.id;
          setUser(verification.user);
        }
        return;
      }

      // No local session found -> bounded single verification before settling as guest
      const verification = await getUserWithStatus(6_000);
      if (cancelled) return;
      const u = verification.user;
      lastAuthId.current = u?.id ?? null;
      userIdRef.current = u?.id ?? null;
      setUser(u);
      setAuthResolved(true);
    })();

    const unsub = onAuthChange((u) => {
      const id = u?.id ?? null;
      if (id === lastAuthId.current) {
        setUser(u);
        return;
      }
      lastAuthId.current = id;
      setUser(u);
      setAuthResolved(true);
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  // Decoupled per-user hydration effect: runs cleanly once per account switch without racing onAuthChange.
  const activeUserId = user?.id ?? null;
  useEffect(() => {
    if (!authResolved) return;
    const seq = ++hydrateSeqRef.current;

    if (!activeUserId) {
      if (persistTimer.current) clearTimeout(persistTimer.current);
      if (syncTimer.current) clearTimeout(syncTimer.current);
      if (idleHydrateCancel.current) {
        idleHydrateCancel.current();
        idleHydrateCancel.current = null;
      }
      userIdRef.current = null;
      const guest = freshUserData(null);
      dataRef.current = guest;
      // Intentional boot state settlement for guest session
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setData(guest);
      setCloudStatus("offline");
      hydrated.current = true;
      return;
    }

    void hydrateForUser(activeUserId, seq);

    return () => {
      if (syncTimer.current) clearTimeout(syncTimer.current);
      if (persistTimer.current) clearTimeout(persistTimer.current);
      if (idleHydrateCancel.current) {
        idleHydrateCancel.current();
        idleHydrateCancel.current = null;
      }
    };
  }, [authResolved, activeUserId, hydrateForUser]);

  const commit = useCallback(
    (updater: (prev: AppData) => AppData) => {
      setData((prev) => {
        const base = prev ?? dataRef.current ?? createInitialData();
        const updated = updater(base);
        // Si el updater no cambió nada (p. ej. ensureDayRoutines), evita trabajo pesado
        if (updated === base) {
          dataRef.current = base;
          return base;
        }
        // applyDerivedSync recorre todo el historial: solo correrlo cuando
        // cambian las colecciones que lee (o cambió el día)
        const today = todayISO();
        const dayChanged = lastDerivedDate.current !== today;
        let next = updated;
        if (dayChanged || derivedInputsChanged(base, updated)) {
          next = applyDerivedSync(updated, today);
          lastDerivedDate.current = today;
        }
        dataRef.current = next;
        if (hydrated.current) schedulePersist(next);
        return next;
      });
    },
    [schedulePersist]
  );

  const [bootFallback] = useState<AppData>(() => freshUserData(null));

  const value = useMemo<DataContextValue>(() => {
    const activeData = data ?? bootFallback;

    return {
      data: activeData,
      ready: data !== null,
      user,

      updateProfile: (patch) => {
        commit((prev) => ({
          ...prev,
          profile: typeof patch === "function" ? patch(prev.profile) : { ...prev.profile, ...patch },
        }));
      },

      updateSettings: (patch) => {
        commit((prev) => ({
          ...prev,
          profile: {
            ...prev.profile,
            settings: { ...prev.profile.settings, ...patch },
          },
        }));
      },

      ensureDayRoutines: (date) => {
        // applyDerivedSync (en commit) crea filas y marca evidencia del día
        commit((prev) => prev);
      },

      setRoutineStatus: (date, itemKey, status, notes) => {
        commit((prev) => {
          const idx = prev.routines.findIndex((r) => r.date === date && r.item_key === itemKey);
          if (idx === -1) {
            const def = allRoutineItemsFor(prev.custom_routine_items).find(
              (i) => i.key === itemKey
            );
            if (!def) return prev;
            return {
              ...prev,
              routines: [
                ...prev.routines,
                {
                  id: uid(),
                  date,
                  item_key: itemKey,
                  block: def.block,
                  status,
                  notes: notes ?? "",
                },
              ],
            };
          }
          const routines = [...prev.routines];
          routines[idx] = {
            ...routines[idx],
            status,
            notes: notes !== undefined ? notes : routines[idx].notes,
          };
          return { ...prev, routines };
        });
      },

      saveMorningRitual: (entry) => {
        commit((prev) => {
          const list = prev.morning_rituals ?? [];
          const stamped: MorningRitualEntry = {
            ...entry,
            updated_at: new Date().toISOString(),
          };
          const idx = list.findIndex((m) => m.date === entry.date);
          const nextList =
            idx === -1
              ? [stamped, ...list]
              : list.map((m, i) => (i === idx ? stamped : m));
          return { ...prev, morning_rituals: nextList };
        });
      },

      updateMorningRitualConfig: (patch) => {
        commit((prev) => ({
          ...prev,
          morning_ritual_config: {
            default_mode: "full",
            future_self_letter: "",
            future_self_updated_at: null,
            verbal_commitment_signed_at: null,
            verbal_commitment_wake_time: "06:00",
            family_agreement_done: false,
            ...(prev.morning_ritual_config ?? {}),
            ...patch,
          },
        }));
      },

      addCustomRoutineItem: (input) => {
        const cleanLabel = input.label.trim();
        const slug = cleanLabel
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "")
          .slice(0, 28);
        const item: CustomRoutineItem = {
          id: uid(),
          key: `custom_${slug || "habito"}_${Math.random().toString(36).slice(2, 6)}`,
          block: input.block,
          label: cleanLabel,
          description: (input.description ?? "").trim(),
          shareWithPartner: Boolean(input.shareWithPartner),
          active: true,
        };
        commit((prev) => ({
          ...prev,
          custom_routine_items: [...(prev.custom_routine_items ?? []), item],
        }));
        return item;
      },

      updateCustomRoutineItem: (id, patch) => {
        commit((prev) => ({
          ...prev,
          custom_routine_items: (prev.custom_routine_items ?? []).map((item) =>
            item.id === id ? { ...item, ...patch } : item
          ),
        }));
      },

      deleteCustomRoutineItem: (id) => {
        const target = (dataRef.current?.custom_routine_items ?? []).find(
          (item) => item.id === id
        );
        commit((prev) => ({
          ...prev,
          custom_routine_items: (prev.custom_routine_items ?? []).filter(
            (item) => item.id !== id
          ),
        }));
        if (target) {
          void syncCustomRoutineItemNow({
            itemKey: target.key,
            block: target.block,
            label: target.label,
            description: target.description,
            shareWithPartner: target.shareWithPartner,
            isActive: false,
          });
        }
      },

      toggleTruthActive: (id) => {
        commit((prev) => ({
          ...prev,
          truths: prev.truths.map((t) => (t.id === id ? { ...t, is_active: !t.is_active } : t)),
        }));
      },

      addCustomTruth: (text, block) => {
        commit((prev) => ({
          ...prev,
          truths: [
            ...prev.truths,
            {
              id: uid(),
              text,
              block,
              is_active: true,
              sort_order: prev.truths.length + 1,
              is_custom: true,
            },
          ],
        }));
      },

      updateTruth: (id, text) => {
        commit((prev) => ({
          ...prev,
          truths: prev.truths.map((t) => (t.id === id ? { ...t, text } : t)),
        }));
      },

      deleteTruth: (id) => {
        commit((prev) => ({
          ...prev,
          truths: prev.truths.filter((t) => t.id !== id),
        }));
        void deleteModuleRowNow("truths", id);
      },

      deletePanicEpisode: (id) => {
        commit((prev) => ({
          ...prev,
          panic_episodes: prev.panic_episodes.filter((e) => e.id !== id),
        }));
        void deleteModuleRowNow("panic_episodes", id);
      },

      deleteExercise: (id) => {
        commit((prev) => ({
          ...prev,
          exercise_logs: prev.exercise_logs.filter((e) => e.id !== id),
        }));
        void deleteModuleRowNow("exercise_logs", id);
      },

      deleteTradingEntry: (id) => {
        commit((prev) => ({
          ...prev,
          trading_entries: prev.trading_entries.filter((e) => e.id !== id),
        }));
        void deleteModuleRowNow("trading_entries", id);
      },

      addBook: (title, author = "") => {
        const id = uid();
        commit((prev) => ({
          ...prev,
          books: [
            ...(prev.books || []),
            {
              id,
              title,
              author,
              notes: "",
              active: true,
              status: "reading" as BookStatus,
              finished_at: null,
              archived_at: null,
              sort_order: (prev.books?.length || 0) + 1,
            },
          ],
        }));
        return id;
      },

      updateBook: (id, patch) => {
        commit((prev) => ({
          ...prev,
          books: (prev.books || []).map((b) => {
            if (b.id !== id) return b;
            const nextPatch: Partial<Book> = { ...patch };
            if (patch.status !== undefined) {
              nextPatch.active = patch.status === "reading";
            } else if (patch.active !== undefined && patch.status === undefined) {
              nextPatch.status = patch.active ? "reading" : b.status === "finished" ? "finished" : "archived";
            }
            return { ...b, ...nextPatch };
          }),
        }));
      },

      deleteBook: (id) => {
        commit((prev) => ({
          ...prev,
          books: (prev.books || []).filter((b) => b.id !== id),
          book_notes: (prev.book_notes || []).filter((n) => n.book_id !== id),
          reading_logs: (prev.reading_logs || []).filter((l) => l.book_id !== id),
        }));
        void deleteBookCascadeNow(id);
      },

      restoreBook: (book, notes, logs) => {
        commit((prev) => {
          const existingBook = (prev.books || []).some((b) => b.id === book.id);
          const existingNoteIds = new Set((prev.book_notes || []).map((n) => n.id));
          const existingLogIds = new Set((prev.reading_logs || []).map((l) => l.id));
          return {
            ...prev,
            books: existingBook ? prev.books : [...(prev.books || []), book],
            book_notes: [
              ...notes.filter((n) => !existingNoteIds.has(n.id)),
              ...(prev.book_notes || []),
            ],
            reading_logs: [
              ...logs.filter((l) => !existingLogIds.has(l.id)),
              ...(prev.reading_logs || []),
            ],
          };
        });
      },

      addBookNote: (bookId, input) => {
        const id = uid();
        const stamp = new Date().toISOString();
        const payload = typeof input === "string" ? { content: input } : input;
        const note: BookNote = {
          id,
          book_id: bookId,
          title: payload.title?.trim() ?? "",
          kind: payload.kind ?? "note",
          location: payload.location?.trim() ?? "",
          pinned: Boolean(payload.pinned),
          content: payload.content.trim(),
          created_at: stamp,
          updated_at: stamp,
        };
        commit((prev) => ({
          ...prev,
          book_notes: [note, ...(prev.book_notes || [])],
        }));
        return id;
      },

      updateBookNote: (id, patch) => {
        const stamp = new Date().toISOString();
        commit((prev) => ({
          ...prev,
          book_notes: (prev.book_notes || []).map((n) => {
            if (n.id !== id) return n;
            return {
              ...n,
              ...patch,
              ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
              ...(patch.location !== undefined ? { location: patch.location.trim() } : {}),
              ...(patch.content !== undefined ? { content: patch.content.trim() } : {}),
              updated_at: stamp,
            };
          }),
        }));
      },

      deleteBookNote: (id) => {
        commit((prev) => ({
          ...prev,
          book_notes: (prev.book_notes || []).filter((n) => n.id !== id),
        }));
        void deleteModuleRowNow("book_notes", id);
      },

      restoreBookNote: (note) => {
        commit((prev) => {
          const notes = prev.book_notes || [];
          if (notes.some((n) => n.id === note.id)) return prev;
          return { ...prev, book_notes: [note, ...notes] };
        });
      },

      saveStudyNote: (bookKey, chapter, content) => {
        commit((prev) => {
          const notes = prev.study_notes || [];
          const existing = notes.find(
            (n) => n.book_key === bookKey && n.chapter === chapter
          );
          const stamp = new Date().toISOString();
          if (existing) {
            return {
              ...prev,
              study_notes: notes.map((n) =>
                n.id === existing.id ? { ...n, content, updated_at: stamp } : n
              ),
            };
          }
          const note: StudyNote = {
            id: uid(),
            book_key: bookKey,
            chapter,
            content,
            updated_at: stamp,
          };
          return { ...prev, study_notes: [note, ...notes] };
        });
      },

      saveVerseMark: (mark) => {
        commit((prev) => {
          const marks = prev.verse_marks || [];
          const existing = marks.find(
            (m) =>
              m.book_key === mark.book_key &&
              m.chapter === mark.chapter &&
              m.verse === mark.verse
          );
          // Sin subrayado ni comentario: eliminar la marca si existe
          if (!mark.color && !mark.comment.trim()) {
            return existing ? { ...prev, verse_marks: marks.filter((m) => m.id !== existing.id) } : prev;
          }
          if (existing) {
            return {
              ...prev,
              verse_marks: marks.map((m) =>
                m.id === existing.id ? { ...m, color: mark.color, comment: mark.comment } : m
              ),
            };
          }
          const entry: VerseMark = {
            id: mark.id ?? uid(),
            book_key: mark.book_key,
            chapter: mark.chapter,
            verse: mark.verse,
            color: mark.color,
            comment: mark.comment,
            created_at: new Date().toISOString(),
          };
          return { ...prev, verse_marks: [...marks, entry] };
        });
      },

      deleteVerseMark: (id) => {
        commit((prev) => ({
          ...prev,
          verse_marks: (prev.verse_marks || []).filter((m) => m.id !== id),
        }));
      },

      markScriptureStudied: (date, passageKey) => {
        commit((prev) => {
          const next = markScriptureStudiedIn(prev.scripture_logs, date, passageKey, uid);
          return next === prev.scripture_logs ? prev : { ...prev, scripture_logs: next };
        });
      },

      saveSermonIdea: (idea) => {
        const id = idea.id ?? uid();
        const stamp = new Date().toISOString();
        commit((prev) => {
          const ideas = prev.sermon_ideas || [];
          const existing = ideas.find((i) => i.id === id);
          if (existing) {
            return {
              ...prev,
              sermon_ideas: ideas.map((i) =>
                i.id === id ? { ...i, ...idea, id, updated_at: stamp } : i
              ),
            };
          }
          const entry: SermonIdea = { ...idea, id, created_at: stamp, updated_at: stamp };
          return { ...prev, sermon_ideas: [entry, ...ideas] };
        });
        return id;
      },

      deleteSermonIdea: (id) => {
        commit((prev) => ({
          ...prev,
          sermon_ideas: (prev.sermon_ideas || []).filter((i) => i.id !== id),
        }));
        void deleteModuleRowNow("sermon_ideas", id);
      },

      restoreSermonIdea: (idea) => {
        commit((prev) => {
          const ideas = prev.sermon_ideas || [];
          if (ideas.some((i) => i.id === idea.id)) return prev;
          return { ...prev, sermon_ideas: [idea, ...ideas] };
        });
      },

      addReadingLog: (log) => {
        commit((prev) => ({
          ...prev,
          reading_logs: [{ id: uid(), ...log }, ...(prev.reading_logs || [])],
        }));
      },

      deleteReadingLog: (id) => {
        commit((prev) => ({
          ...prev,
          reading_logs: (prev.reading_logs || []).filter((l) => l.id !== id),
        }));
        void deleteModuleRowNow("reading_logs", id);
      },

      restoreReadingLog: (log) => {
        commit((prev) => {
          const logs = prev.reading_logs || [];
          if (logs.some((l) => l.id === log.id)) return prev;
          return { ...prev, reading_logs: [log, ...logs] };
        });
      },

      logTruthSession: (slot, truthIds, reps) => {
        const date = todayISO();
        commit((prev) => {
          const filtered = prev.truth_sessions.filter((s) => !(s.date === date && s.slot === slot));
          return {
            ...prev,
            truth_sessions: [
              ...filtered,
              {
                id: uid(),
                date,
                slot,
                completed: true,
                reps_total: reps,
                truth_ids: truthIds,
              },
            ],
          };
        });
      },

      saveScripture: (log) => {
        commit((prev) => {
          const existing = prev.scripture_logs.find((s) => s.date === log.date);
          if (existing) {
            return {
              ...prev,
              scripture_logs: prev.scripture_logs.map((s) =>
                s.date === log.date
                  ? {
                      ...s,
                      passage_key: log.passage_key,
                      done: log.done,
                      highlight_phrase: log.highlight_phrase,
                    }
                  : s
              ),
            };
          }
          return {
            ...prev,
            scripture_logs: [
              ...prev.scripture_logs,
              {
                id: log.id ?? uid(),
                date: log.date,
                passage_key: log.passage_key,
                done: log.done,
                highlight_phrase: log.highlight_phrase,
              },
            ],
          };
        });
      },

      addPanicEpisode: (ep) => {
        commit((prev) => ({
          ...prev,
          panic_episodes: [{ id: uid(), ...ep }, ...prev.panic_episodes],
        }));
      },

      updatePanicEpisode: (id, patch) => {
        commit((prev) => ({
          ...prev,
          panic_episodes: prev.panic_episodes.map((e) => (e.id === id ? { ...e, ...patch } : e)),
        }));
      },

      saveJournal: (entry) => {
        const existingBefore = (dataRef.current?.journal_entries ?? []).find(
          (j) => j.date === entry.date
        );
        const resolvedId = existingBefore?.id ?? entry.id ?? uid();
        const stamp = new Date().toISOString();
        commit((prev) => {
          const existing = prev.journal_entries.find((j) => j.date === entry.date);
          if (existing) {
            return {
              ...prev,
              journal_entries: prev.journal_entries.map((j) =>
                j.date === entry.date
                  ? {
                      ...j,
                      title: entry.title !== undefined ? entry.title : (j.title ?? ""),
                      mood: entry.mood !== undefined ? entry.mood : (j.mood ?? ""),
                      gracias: entry.gracias,
                      verdad: entry.verdad,
                      manana_hare: entry.manana_hare,
                      reflection:
                        entry.reflection !== undefined ? entry.reflection : (j.reflection ?? ""),
                      weekly_notes: entry.weekly_notes,
                      pinned: entry.pinned !== undefined ? entry.pinned : Boolean(j.pinned),
                      updated_at: stamp,
                    }
                  : j
              ),
            };
          }
          return {
            ...prev,
            journal_entries: [
              ...prev.journal_entries,
              {
                id: resolvedId,
                date: entry.date,
                title: entry.title ?? "",
                mood: entry.mood ?? "",
                gracias: entry.gracias,
                verdad: entry.verdad,
                manana_hare: entry.manana_hare,
                reflection: entry.reflection ?? "",
                weekly_notes: entry.weekly_notes,
                pinned: Boolean(entry.pinned),
                updated_at: stamp,
              },
            ],
          };
        });
        return resolvedId;
      },

      toggleJournalPin: (date) => {
        const stamp = new Date().toISOString();
        commit((prev) => ({
          ...prev,
          journal_entries: prev.journal_entries.map((j) =>
            j.date === date ? { ...j, pinned: !j.pinned, updated_at: stamp } : j
          ),
        }));
      },

      deleteJournalEntry: (id) => {
        commit((prev) => ({
          ...prev,
          journal_entries: prev.journal_entries.filter((j) => j.id !== id),
        }));
        void deleteModuleRowNow("journal_entries", id);
      },

      restoreJournalEntry: (entry) => {
        commit((prev) => {
          if (prev.journal_entries.some((j) => j.id === entry.id || j.date === entry.date)) {
            return prev;
          }
          return { ...prev, journal_entries: [...prev.journal_entries, entry] };
        });
      },

      addHolinessLine: (text) => {
        commit((prev) => ({
          ...prev,
          holiness_lines: [...prev.holiness_lines, { id: uid(), text, active: true }],
        }));
      },

      removeHolinessLine: (id) => {
        commit((prev) => ({
          ...prev,
          holiness_lines: prev.holiness_lines.filter((h) => h.id !== id),
        }));
      },

      addHolinessLog: (log) => {
        commit((prev) => ({
          ...prev,
          holiness_logs: [{ id: uid(), ...log }, ...prev.holiness_logs],
        }));
      },

      addExercise: (log) => {
        commit((prev) => ({
          ...prev,
          exercise_logs: [{ id: uid(), ...log }, ...prev.exercise_logs],
        }));
      },

      updateExercise: (id, patch) => {
        commit((prev) => ({
          ...prev,
          exercise_logs: prev.exercise_logs.map((e) =>
            e.id === id
              ? {
                  ...e,
                  ...patch,
                  details:
                    patch.details !== undefined ? patch.details : e.details,
                }
              : e
          ),
        }));
      },

      addBodyMetric: (entry) => {
        const id = uid();
        commit((prev) => ({
          ...prev,
          body_metrics: [{ id, ...entry }, ...(prev.body_metrics ?? [])],
        }));
        return id;
      },

      deleteBodyMetric: (id) => {
        commit((prev) => ({
          ...prev,
          body_metrics: (prev.body_metrics ?? []).filter((m) => m.id !== id),
        }));
        void deleteModuleRowNow("body_metrics", id);
      },

      upsertRaceGoal: (goal) => {
        const now = new Date().toISOString();
        const id = goal.id ?? uid();
        const saved: FitnessRaceGoal = {
          id,
          title: goal.title,
          race_date: goal.race_date,
          target_distance_km: goal.target_distance_km,
          target_elevation_m: goal.target_elevation_m,
          location: goal.location ?? "",
          notes: goal.notes ?? "",
          calendar_event_id: goal.calendar_event_id ?? null,
          status: goal.status ?? "active",
          created_at: now,
          updated_at: now,
        };
        commit((prev) => {
          const list = Array.isArray(prev.fitness_race_goals) ? prev.fitness_race_goals : [];
          const existing = list.find((g) => g.id === id);
          if (existing) {
            return {
              ...prev,
              fitness_race_goals: list.map((g) =>
                g.id === id
                  ? {
                      ...g,
                      ...saved,
                      created_at: g.created_at,
                      updated_at: now,
                    }
                  : g
              ),
            };
          }
          return {
            ...prev,
            fitness_race_goals: [saved, ...list],
          };
        });
        return saved;
      },

      deleteRaceGoal: (id) => {
        commit((prev) => ({
          ...prev,
          fitness_race_goals: (prev.fitness_race_goals ?? []).filter((g) => g.id !== id),
        }));
        void deleteModuleRowNow("fitness_race_goals", id);
      },

      updateFitnessProfile: (patch) => {
        commit((prev) => {
          const current = normalizeFitnessProfile(prev.fitness_profile ?? defaultFitnessProfile());
          const next: FitnessProfile = {
            ...current,
            ...patch,
            equipment: patch.equipment
              ? { ...current.equipment, ...patch.equipment }
              : current.equipment,
            progressions: patch.progressions
              ? { ...current.progressions, ...patch.progressions }
              : current.progressions,
          };
          return {
            ...prev,
            fitness_profile: normalizeFitnessProfile(next),
          };
        });
      },

      updateExerciseProgression: (chainId, patch) => {
        commit((prev) => {
          const current = normalizeFitnessProfile(prev.fitness_profile ?? defaultFitnessProfile());
          const existing = current.progressions[chainId];
          const nextLevel =
            typeof patch.level === "number"
              ? Math.max(1, Math.min(5, patch.level))
              : existing.level;
          const nextBestReps =
            typeof patch.best_reps === "number"
              ? Math.max(existing.best_reps ?? 0, patch.best_reps)
              : existing.best_reps;
          const nextBestHold =
            typeof patch.best_hold_sec === "number"
              ? Math.max(existing.best_hold_sec ?? 0, patch.best_hold_sec)
              : existing.best_hold_sec;
          return {
            ...prev,
            fitness_profile: {
              ...current,
              progressions: {
                ...current.progressions,
                [chainId]: {
                  level: nextLevel,
                  best_reps: nextBestReps,
                  best_hold_sec: nextBestHold,
                  updated_at: new Date().toISOString(),
                },
              },
            },
          };
        });
      },

      addSoftwareSession: (s) => {
        commit((prev) => ({
          ...prev,
          software_sessions: [{ id: uid(), ...s }, ...(prev.software_sessions ?? [])],
        }));
      },

      saveSoftwareWeekly: (w) => {
        commit((prev) => {
          const list = Array.isArray(prev.software_weekly) ? prev.software_weekly : [];
          const existing = list.find((x) => x.week_start === w.week_start);
          if (existing) {
            return {
              ...prev,
              software_weekly: list.map((x) =>
                x.week_start === w.week_start
                  ? {
                      ...x,
                      deliverable_text: w.deliverable_text,
                      done: w.done,
                    }
                  : x
              ),
            };
          }
          return {
            ...prev,
            software_weekly: [
              {
                id: w.id ?? uid(),
                week_start: w.week_start,
                deliverable_text: w.deliverable_text,
                done: w.done,
              },
              ...list,
            ],
          };
        });
      },

      updateTradingRules: (rules) => {
        commit((prev) => ({ ...prev, trading_rules: rules }));
      },

      addTradingEntry: (e) => {
        commit((prev) => ({
          ...prev,
          trading_entries: [{ id: uid(), ...e }, ...prev.trading_entries],
        }));
      },

      updateReading: (book, patch) => {
        commit((prev) => ({
          ...prev,
          reading: prev.reading.map((r) =>
            r.book_key === book
              ? { ...r, ...patch, updated_at: new Date().toISOString() }
              : r
          ),
        }));
      },

      setBoardCell: (weekStart, day, pillar, checked, panicScore = null) => {
        commit((prev) => {
          const idx = prev.weekly_board.findIndex(
            (c) => c.week_start === weekStart && c.day === day && c.pillar === pillar
          );
          if (idx >= 0) {
            const weekly_board = [...prev.weekly_board];
            weekly_board[idx] = {
              ...weekly_board[idx],
              checked,
              panic_score: panicScore !== undefined ? panicScore : weekly_board[idx].panic_score,
            };
            return { ...prev, weekly_board };
          }
          const cell: WeeklyBoardCell = {
            id: uid(),
            week_start: weekStart,
            day,
            pillar,
            checked,
            panic_score: panicScore ?? null,
          };
          return { ...prev, weekly_board: [...prev.weekly_board, cell] };
        });
      },

      toggleMilestone: (phase, key) => {
        commit((prev) => ({
          ...prev,
          phase_milestones: prev.phase_milestones.map((m) =>
            m.phase === phase && m.key === key
              ? {
                  ...m,
                  done: !m.done,
                  done_at: !m.done ? new Date().toISOString() : null,
                }
              : m
          ),
        }));
      },

      exportJson: () => exportDataJson(data ?? bootFallback),
      importJson: (json) => {
        const uid = userIdRef.current;
        const next = applyDerivedSync(importDataJson(json, uid), todayISO());
        dataRef.current = next;
        setData(next);
        schedulePersist(next);
      },
      resetAll: () => {
        const uid = userIdRef.current;
        const next = applyDerivedSync(resetAllData(uid), todayISO());
        dataRef.current = next;
        setData(next);
        schedulePersist(next);
      },
      completeOnboarding: (name, planStart, packId, focus, manual) => {
        commit((prev) => {
          // Solo al terminar onboarding se aplica pack (usuarios nuevos).
          // Cuentas ya iniciadas no pasan por aquí → contenido intacto.
          let next = prev;
          if (packId && !prev.profile.onboarding_done) {
            next = applyPackToData(prev, packId as ContentPackId);

            // Modo manual: el usuario escribió sus propias verdades/frase.
            // Se usa el pack solo como esqueleto (libros, hitos, líneas de santidad).
            if (manual?.truths?.length) {
              next = {
                ...next,
                truths: manual.truths.map((t, i) => ({
                  id: uid(),
                  text: t.text,
                  block: t.block,
                  is_active: true,
                  sort_order: i + 1,
                  is_custom: true,
                })),
              };
            }
            if (manual?.seasonPhrase?.trim()) {
              next = {
                ...next,
                profile: {
                  ...next.profile,
                  settings: {
                    ...next.profile.settings,
                    season_phrase: manual.seasonPhrase.trim(),
                  },
                },
              };
            }
            if (manual?.books?.length) {
              next = {
                ...next,
                books: manual.books.map((b, i) => ({
                  id: uid(),
                  title: b.title,
                  author: b.author,
                  notes: "",
                  active: true,
                  sort_order: i + 1,
                })),
              };
            }

            // Propósito y Trading: aplican a modo pack Y manual (no exclusivo de "manual").
            next = {
              ...next,
              profile: {
                ...next.profile,
                settings: {
                  ...next.profile.settings,
                  purpose_label: manual?.purposeLabel?.trim() || "Propósito",
                  trading_enabled: manual?.tradingEnabled ?? false,
                },
              },
            };
          }
          const owner = userIdRef.current ?? next.owner_user_id ?? null;
          return {
            ...next,
            owner_user_id: owner,
            profile: {
              ...next.profile,
              name,
              plan_start_date: planStart,
              onboarding_done: true,
              accepted_disclaimer: true,
              settings: {
                ...next.profile.settings,
                focus_areas: focus?.areas ?? next.profile.settings.focus_areas ?? [],
                primary_focus: focus?.primary ?? next.profile.settings.primary_focus ?? "",
                focus_note: focus?.note ?? next.profile.settings.focus_note ?? "",
              },
            },
          };
        });
      },

      forceSync: async () => {
        await new Promise((r) => setTimeout(r, 0));
        const current = dataRef.current ?? data;
        if (!current) return;
        const uid = userIdRef.current;
        setCloudStatus("syncing");
        try {
          saveData(current, uid);
        } catch {
          /* ignore */
        }
        if (!uid) {
          setCloudStatus("offline");
          return;
        }
        const r = await pushCloudData(current);
        setCloudStatus(r.ok ? "saved" : "error");
      },

      refreshFromCloud: async () => {
        const current = dataRef.current ?? data;
        const uid = userIdRef.current;
        if (!current || !uid) return;
        const updated = await pullAuthoritativeActivities(current);
        if (!updated) return;
        const synced = applyDerivedSync(updated, todayISO());
        dataRef.current = synced;
        setData(synced);
        try {
          saveData(synced, uid);
        } catch {
          /* ignore */
        }
        await pushCloudData(synced);
      },

      refreshScores: () => {
        // no-op liviano: el score de hoy se calcula en dashboard al vuelo
      },
    };
  }, [data, bootFallback, commit, user]);

  return (
    <DataContext.Provider value={value}>
      <CloudStatusContext.Provider value={cloudStatus}>
        {children}
      </CloudStatusContext.Provider>
    </DataContext.Provider>
  );
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error("useData debe usarse dentro de DataProvider");
  return ctx;
}

/**
 * Isolated cloud sync status subscription so `"syncing" → "saved"` transitions
 * only re-render status badges instead of the entire DataContext tree.
 */
export function useCloudStatus(): CloudSyncStatus {
  return useContext(CloudStatusContext);
}

export function useRoutineCompletion(date: string = todayISO()) {
  const { data } = useData();
  return useMemo(() => {
    const allItems = allRoutineItemsFor(data.custom_routine_items);
    const activeKeys = new Set(allItems.map((i) => i.key));
    const day = data.routines.filter((r) => r.date === date && activeKeys.has(r.item_key));
    const total = allItems.length;
    const done = day.filter((r) => r.status === "done" || r.status === "partial").length;
    const fullDone = day.filter((r) => r.status === "done").length;
    return {
      total,
      done,
      fullDone,
      percent: total ? Math.round((done / total) * 100) : 0,
    };
  }, [data.routines, data.custom_routine_items, date]);
}

export function useStreak() {
  const { data } = useData();
  return useMemo(() => {
    const allItems = allRoutineItemsFor(data.custom_routine_items);
    const total = allItems.length;
    // Simple streak: consecutive days ending today with >= 80% done
    let streak = 0;
    const byDate = new Map<string, RoutineEntry[]>();
    data.routines.forEach((r) => {
      const list = byDate.get(r.date) ?? [];
      list.push(r);
      byDate.set(r.date, list);
    });
    const d = new Date();
    for (let i = 0; i < 120; i++) {
      const iso = formatLocalDate(d);
      const list = byDate.get(iso) ?? [];
      const done = list.filter((r) => r.status === "done" || r.status === "partial").length;
      const pct = total ? done / total : 0;
      if (pct >= 0.8) {
        streak++;
        d.setDate(d.getDate() - 1);
      } else if (i === 0) {
        // today incomplete doesn't break past streak check — stop
        break;
      } else {
        break;
      }
    }
    return streak;
  }, [data.routines, data.custom_routine_items]);
}

function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export { weekStartISO, todayISO };
