"use client";

import type {
  AppData,
  BodyMetricEntry,
  Book,
  BookNote,
  BookNoteKind,
  BookStatus,
  ExerciseLog,
  FitnessRaceGoal,
  ItemStatus,
  JournalEntry,
  JournalMood,
  PanicEpisode,
  ReadingLog,
  RoutineEntry,
  ScriptureLog,
  SermonIdea,
  SoftwareSession,
  SoftwareWeekly,
  TradingEntry,
  Truth,
  TruthSession,
} from "@/lib/types";
import { tryCreateClient } from "./client";
import { computeDailyScore, findPreviousDayScore } from "@/lib/scoring";
import { todayISO } from "@/lib/plan-calendar";
import { migrateData } from "@/lib/storage";
import {
  BASE_ROUTINE_KEY_SET,
  allRoutineItemsFor,
  type RoutineBlock,
} from "@/lib/seeds/content";

function parseBookStatus(raw: unknown, active: boolean, fallback?: BookStatus): BookStatus {
  if (raw === "reading" || raw === "finished" || raw === "archived") return raw;
  if (fallback) {
    // Respect explicit active=false changes from external writers if local still thinks reading
    if (!active && fallback === "reading") return "archived";
    return fallback;
  }
  return active ? "reading" : "archived";
}

function parseBookNoteKind(raw: unknown, fallback?: BookNoteKind): BookNoteKind {
  if (
    raw === "note" ||
    raw === "quote" ||
    raw === "insight" ||
    raw === "reflection" ||
    raw === "action"
  ) {
    return raw;
  }
  return fallback ?? "note";
}

function parseJournalMood(raw: unknown, fallback?: JournalMood): JournalMood {
  if (
    raw === "" ||
    raw === "paz" ||
    raw === "agradecido" ||
    raw === "enfocado" ||
    raw === "cansado" ||
    raw === "inquieto"
  ) {
    return raw;
  }
  return fallback ?? "";
}

function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  const msg = (error.message ?? "").toLowerCase();
  return msg.includes("column") && (msg.includes("does not exist") || msg.includes("schema cache"));
}

function mergeById<T extends { id: string }>(local: T[], remote: T[]): T[] {
  const map = new Map<string, T>();
  local.forEach((x) => map.set(x.id, x));
  remote.forEach((x) => map.set(x.id, x));
  return [...map.values()];
}

const CLOUD_SYNC_META_PREFIX = "bosque:cloud-sync-meta:v1:";

interface CloudSyncMeta {
  snapshotUpdatedAt: string | null;
  syncedAt: number;
}

function readCloudSyncMeta(userId: string): CloudSyncMeta | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${CLOUD_SYNC_META_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CloudSyncMeta>;
    if (typeof parsed.syncedAt !== "number") return null;
    return {
      snapshotUpdatedAt:
        typeof parsed.snapshotUpdatedAt === "string"
          ? parsed.snapshotUpdatedAt
          : null,
      syncedAt: parsed.syncedAt,
    };
  } catch {
    return null;
  }
}

function writeCloudSyncMeta(userId: string, snapshotUpdatedAt: string | null) {
  if (typeof window === "undefined") return;
  try {
    const meta: CloudSyncMeta = {
      snapshotUpdatedAt,
      syncedAt: Date.now(),
    };
    window.localStorage.setItem(
      `${CLOUD_SYNC_META_PREFIX}${userId}`,
      JSON.stringify(meta)
    );
  } catch {
    /* ignore storage quota */
  }
}

export type PullCloudSmartResult =
  | { status: "updated"; data: AppData }
  | { status: "unchanged" }
  | { status: "empty" }
  | { status: "error" };

export async function pullCloudDataSmart(options?: {
  /** On warm reloads where localStorage already painted, skip the 17 module table queries
   *  when `app_snapshots.updated_at` matches and the last full sync ran within this window. */
  skipIfUnchangedWithinMs?: number;
}): Promise<PullCloudSmartResult> {
  const sb = tryCreateClient();
  if (!sb) return { status: "empty" };
  // getSession lee la sesión local (sin round-trip de red como getUser)
  const { data: auth } = await sb.auth.getSession();
  if (!auth.session?.user) return { status: "empty" };
  const userId = auth.session.user.id;

  const skipWindowMs = options?.skipIfUnchangedWithinMs ?? 0;
  if (skipWindowMs > 0) {
    const meta = readCloudSyncMeta(userId);
    if (meta && meta.snapshotUpdatedAt && Date.now() - meta.syncedAt < skipWindowMs) {
      const { data: headRow, error: headErr } = await sb
        .from("app_snapshots")
        .select("updated_at")
        .eq("user_id", userId)
        .maybeSingle();
      if (!headErr && headRow?.updated_at && String(headRow.updated_at) === meta.snapshotUpdatedAt) {
        return { status: "unchanged" };
      }
    }
  }

  // Single parallel wave: fetch app_snapshots alongside the 17 relational module tables
  // instead of waiting sequentially on app_snapshots first (cuts cold-start latency in half).
  const snapshotPromise = sb
    .from("app_snapshots")
    .select("data, updated_at")
    .eq("user_id", userId)
    .maybeSingle();

  const modulesPromise = Promise.all([
    sb.from("books").select("*").eq("user_id", userId),
    sb.from("book_notes").select("*").eq("user_id", userId),
    sb.from("reading_logs").select("*").eq("user_id", userId),
    sb.from("software_sessions").select("*").eq("user_id", userId),
    sb.from("software_weekly").select("*").eq("user_id", userId),
    sb.from("trading_entries").select("*").eq("user_id", userId),
    sb.from("exercise_logs").select("*").eq("user_id", userId),
    sb.from("journal_entries").select("*").eq("user_id", userId),
    sb.from("daily_routines").select("*").eq("user_id", userId),
    sb.from("panic_episodes").select("*").eq("user_id", userId),
    sb
      .from("routine_items")
      .select("*")
      .eq("user_id", userId)
      .eq("is_custom", true)
      .eq("is_active", true),
    sb.from("sermon_ideas").select("*").eq("user_id", userId),
    sb.from("scripture_logs").select("*").eq("user_id", userId),
    sb.from("truth_sessions").select("*").eq("user_id", userId),
    sb.from("truths").select("*").eq("user_id", userId).eq("is_custom", true),
    sb.from("body_metrics").select("*").eq("user_id", userId),
    sb.from("fitness_race_goals").select("*").eq("user_id", userId),
  ]);

  const { data, error } = await snapshotPromise;

  if (error) {
    console.error("pullCloudData", error);
    void modulesPromise.catch(() => undefined);
    return { status: "error" };
  }

  let app = data?.data ? migrateData(data.data as AppData) : null;
  if (!app) {
    void modulesPromise.catch(() => undefined);
    return { status: "empty" };
  }
  const snapshotUpdatedAt =
    typeof data?.updated_at === "string" ? data.updated_at : null;

  try {
    const [
      booksRes,
      notesRes,
      logsRes,
      softSessRes,
      softWeekRes,
      tradeRes,
      exRes,
      jourRes,
      routinesRes,
      panicRes,
      customItemsRes,
      sermonRes,
      scriptureRes,
      truthSessRes,
      customTruthsRes,
      bodyMetricsRes,
      raceGoalsRes,
    ] = await modulesPromise;

    if (booksRes.data?.length) {
      const existingById = new Map((app.books || []).map((b) => [b.id, b]));
      const books: Book[] = booksRes.data.map((b) => {
        const prev = existingById.get(String(b.id));
        const active = b.active !== false;
        const status = parseBookStatus(b.status, active, prev?.status);
        return {
          id: String(b.id),
          title: String(b.title),
          author: String(b.author ?? ""),
          notes: String(b.notes ?? ""),
          active: status === "reading",
          status,
          finished_at:
            b.finished_at !== undefined ? (b.finished_at ? String(b.finished_at) : null) : (prev?.finished_at ?? null),
          archived_at:
            b.archived_at !== undefined ? (b.archived_at ? String(b.archived_at) : null) : (prev?.archived_at ?? null),
          sort_order: Number(b.sort_order ?? 0),
        };
      });
      app = { ...app, books: mergeById(app.books || [], books) };
    }

    if (notesRes.data?.length) {
      const existingById = new Map((app.book_notes || []).map((n) => [n.id, n]));
      const book_notes: BookNote[] = notesRes.data.map((n) => {
        const prev = existingById.get(String(n.id));
        const createdAt = String(n.created_at ?? new Date().toISOString());
        return {
          id: String(n.id),
          book_id: String(n.book_id),
          title: n.title !== undefined ? String(n.title ?? "") : (prev?.title ?? ""),
          kind: parseBookNoteKind(n.kind, prev?.kind),
          location: n.location !== undefined ? String(n.location ?? "") : (prev?.location ?? ""),
          pinned: n.pinned !== undefined ? Boolean(n.pinned) : Boolean(prev?.pinned),
          content: String(n.content ?? ""),
          created_at: createdAt,
          updated_at: n.updated_at !== undefined ? String(n.updated_at ?? createdAt) : (prev?.updated_at ?? createdAt),
        };
      });
      app = {
        ...app,
        book_notes: mergeById(app.book_notes || [], book_notes).sort((a, b) =>
          b.created_at.localeCompare(a.created_at)
        ),
      };
    }

    if (logsRes.data?.length) {
      const reading_logs: ReadingLog[] = logsRes.data.map((l) => ({
        id: l.id,
        book_id: l.book_id,
        date: l.date,
        progress_label: l.progress_label ?? "",
        notes: l.notes ?? "",
        filter_keep: l.filter_keep ?? null,
      }));
      app = { ...app, reading_logs: mergeById(app.reading_logs || [], reading_logs) };
    }

    if (softSessRes.data?.length) {
      const software_sessions: SoftwareSession[] = softSessRes.data.map((s) => ({
        id: s.id,
        date: s.date,
        minutes: s.minutes ?? 0,
        deliverable: s.deliverable ?? "",
        notes: s.notes ?? "",
      }));
      app = {
        ...app,
        software_sessions: mergeById(app.software_sessions || [], software_sessions),
      };
    }

    if (softWeekRes.data?.length) {
      const software_weekly: SoftwareWeekly[] = softWeekRes.data.map((w) => ({
        id: w.id,
        week_start: w.week_start,
        deliverable_text: w.deliverable_text ?? "",
        done: !!w.done,
      }));
      // merge by week_start
      const map = new Map<string, SoftwareWeekly>();
      (app.software_weekly || []).forEach((w) => map.set(w.week_start, w));
      software_weekly.forEach((w) => map.set(w.week_start, w));
      app = { ...app, software_weekly: [...map.values()] };
    }

    if (tradeRes.data?.length) {
      const trading_entries: TradingEntry[] = tradeRes.data.map((t) => ({
        id: t.id,
        date: t.date,
        thesis: t.thesis ?? "",
        emotion: t.emotion ?? 0,
        result: t.result ?? "",
        lesson: t.lesson ?? "",
        skipped_reason: t.skipped_reason ?? "",
      }));
      app = {
        ...app,
        trading_entries: mergeById(app.trading_entries || [], trading_entries),
      };
    }

    if (exRes.data?.length) {
      const existingById = new Map((app.exercise_logs || []).map((e) => [e.id, e]));
      const exercise_logs: ExerciseLog[] = exRes.data.map((e) => {
        const prev = existingById.get(String(e.id));
        return {
          id: String(e.id),
          date: String(e.date),
          minutes: Number(e.minutes ?? 0),
          circuit_done: !!e.circuit_done,
          walk_only: !!e.walk_only,
          rpe: Number(e.rpe ?? 0),
          notes: String(e.notes ?? ""),
          discipline:
            e.discipline === "calisthenics" ||
            e.discipline === "mtb" ||
            e.discipline === "mobility" ||
            e.discipline === "walk" ||
            e.discipline === "other"
              ? e.discipline
              : prev?.discipline,
          session_title:
            e.session_title !== undefined
              ? String(e.session_title ?? "")
              : (prev?.session_title ?? ""),
          routine_id:
            e.routine_id !== undefined
              ? (e.routine_id ? String(e.routine_id) : null)
              : (prev?.routine_id ?? null),
          details:
            e.details !== undefined
              ? (e.details ?? null)
              : (prev?.details ?? null),
        };
      });
      app = {
        ...app,
        exercise_logs: mergeById(app.exercise_logs || [], exercise_logs),
      };
    }

    if (bodyMetricsRes.data?.length) {
      const body_metrics: BodyMetricEntry[] = bodyMetricsRes.data.map((m) => ({
        id: String(m.id),
        date: String(m.date),
        weight_kg: Number(m.weight_kg),
        body_fat_pct: m.body_fat_pct != null ? Number(m.body_fat_pct) : null,
        waist_cm: m.waist_cm != null ? Number(m.waist_cm) : null,
        notes: String(m.notes ?? ""),
      }));
      app = {
        ...app,
        body_metrics: mergeById(app.body_metrics || [], body_metrics),
      };
    }

    if (raceGoalsRes.data?.length) {
      const fitness_race_goals: FitnessRaceGoal[] = raceGoalsRes.data.map((g) => ({
        id: String(g.id),
        title: String(g.title),
        race_date: String(g.race_date),
        target_distance_km: Number(g.target_distance_km ?? 0),
        target_elevation_m: Number(g.target_elevation_m ?? 0),
        location: String(g.location ?? ""),
        notes: String(g.notes ?? ""),
        calendar_event_id: g.calendar_event_id ? String(g.calendar_event_id) : null,
        status:
          g.status === "completed" || g.status === "cancelled" ? g.status : "active",
        created_at: String(g.created_at ?? new Date().toISOString()),
        updated_at: String(g.updated_at ?? new Date().toISOString()),
      }));
      app = {
        ...app,
        fitness_race_goals: mergeById(app.fitness_race_goals || [], fitness_race_goals),
      };
    }

    if (jourRes.data?.length) {
      const existingByDate = new Map((app.journal_entries || []).map((j) => [j.date, j]));
      const journal_entries: JournalEntry[] = jourRes.data.map((j) => {
        const dateStr = String(j.date);
        const prev = existingByDate.get(dateStr);
        return {
          id: String(j.id),
          date: dateStr,
          title: j.title !== undefined ? String(j.title ?? "") : (prev?.title ?? ""),
          mood:
            j.mood !== undefined
              ? parseJournalMood(j.mood, prev?.mood)
              : (prev?.mood ?? ""),
          gracias: String(j.gracias ?? ""),
          verdad: String(j.verdad ?? ""),
          manana_hare: String(j.manana_hare ?? ""),
          reflection:
            j.reflection !== undefined
              ? String(j.reflection ?? "")
              : (prev?.reflection ?? ""),
          weekly_notes: String(j.weekly_notes ?? ""),
          pinned: j.pinned !== undefined ? Boolean(j.pinned) : Boolean(prev?.pinned),
          updated_at:
            j.updated_at !== undefined
              ? String(j.updated_at ?? "")
              : (prev?.updated_at ?? undefined),
        };
      });
      // merge by date
      const map = new Map<string, JournalEntry>();
      (app.journal_entries || []).forEach((j) => map.set(j.date, j));
      journal_entries.forEach((j) => map.set(j.date, j));
      app = { ...app, journal_entries: [...map.values()] };
    }

    if (routinesRes.data?.length) {
      const map = new Map<string, RoutineEntry>();
      (app.routines || []).forEach((r) => map.set(`${r.date}::${r.item_key}`, r));
      routinesRes.data.forEach((r) => {
        const key = `${r.date}::${r.item_key}`;
        if (!map.has(key)) {
          map.set(key, {
            id: r.id,
            date: r.date,
            item_key: r.item_key,
            block: r.block as RoutineBlock,
            status: (r.status || "pending") as ItemStatus,
            notes: r.notes ?? "",
          });
        }
      });
      app = { ...app, routines: [...map.values()] };
    }

    if (panicRes.data?.length) {
      const panic_episodes: PanicEpisode[] = panicRes.data.map((p) => ({
        id: String(p.id),
        started_at: String(p.started_at ?? new Date().toISOString()),
        intensity_before: Number(p.intensity_before ?? 5),
        intensity_after:
          p.intensity_after !== null && p.intensity_after !== undefined
            ? Number(p.intensity_after)
            : null,
        trigger: String(p.trigger ?? ""),
        helped: String(p.helped ?? ""),
        notes: String(p.notes ?? ""),
        protocol_completed: Boolean(p.protocol_completed),
      }));
      app = {
        ...app,
        panic_episodes: mergeById(app.panic_episodes || [], panic_episodes).sort((a, b) =>
          b.started_at.localeCompare(a.started_at)
        ),
      };
    }

    if (customItemsRes.data?.length) {
      const remoteCustom = customItemsRes.data.map((c) => ({
        id: String(c.id),
        key: String(c.item_key),
        block: c.block as RoutineBlock,
        label: String(c.label),
        description: String(c.description ?? ""),
        shareWithPartner: Boolean(c.share_with_partner),
        active: c.is_active !== false,
      }));
      const byKey = new Map((app.custom_routine_items ?? []).map((i) => [i.key, i]));
      for (const item of remoteCustom) {
        byKey.set(item.key, item);
      }
      app = { ...app, custom_routine_items: [...byKey.values()] };
    }

    if (sermonRes.data?.length) {
      const existingById = new Map((app.sermon_ideas || []).map((s) => [s.id, s]));
      const ideas: SermonIdea[] = sermonRes.data.map((s) => {
        const prev = existingById.get(String(s.id));
        return {
          id: String(s.id),
          title: String(s.title),
          book_key: String(s.book_key ?? ""),
          chapter: Number(s.chapter ?? 1),
          verse_start: s.verse_start !== null && s.verse_start !== undefined ? Number(s.verse_start) : null,
          verse_end: s.verse_end !== null && s.verse_end !== undefined ? Number(s.verse_end) : null,
          content: String(s.content ?? ""),
          status: (s.status as SermonIdea["status"]) || "seed",
          source_journal_id:
            s.source_journal_id !== undefined
              ? (s.source_journal_id ? String(s.source_journal_id) : null)
              : (prev?.source_journal_id ?? null),
          source_journal_date:
            s.source_journal_date !== undefined
              ? (s.source_journal_date ? String(s.source_journal_date) : null)
              : (prev?.source_journal_date ?? null),
          created_at: String(s.created_at ?? new Date().toISOString()),
          updated_at: String(s.updated_at ?? new Date().toISOString()),
        };
      });
      app = {
        ...app,
        sermon_ideas: mergeById(app.sermon_ideas || [], ideas).sort((a, b) =>
          b.updated_at.localeCompare(a.updated_at)
        ),
      };
    }

    if (scriptureRes.data?.length) {
      const map = new Map<string, ScriptureLog>();
      (app.scripture_logs || []).forEach((s) => map.set(s.date, s));
      scriptureRes.data.forEach((s) => {
        map.set(String(s.date), {
          id: String(s.id),
          date: String(s.date),
          passage_key: String(s.passage_key ?? ""),
          done: Boolean(s.done),
          highlight_phrase: String(s.highlight_phrase ?? ""),
        });
      });
      app = { ...app, scripture_logs: [...map.values()] };
    }

    if (truthSessRes.data?.length) {
      const remoteSessions: TruthSession[] = truthSessRes.data.map((s) => ({
        id: String(s.id),
        date: String(s.date),
        slot: (s.slot as TruthSession["slot"]) || "morning",
        completed: Boolean(s.completed),
        reps_total: Number(s.reps_total ?? 0),
        truth_ids: Array.isArray(s.truth_ids) ? s.truth_ids.map(String) : [],
      }));
      app = {
        ...app,
        truth_sessions: mergeById(app.truth_sessions || [], remoteSessions),
      };
    }

    if (customTruthsRes.data?.length) {
      const remoteTruths: Truth[] = customTruthsRes.data.map((t) => ({
        id: String(t.id),
        text: String(t.text),
        block: (t.block as Truth["block"]) || "A",
        is_active: t.is_active !== false,
        sort_order: Number(t.sort_order ?? 100),
        is_custom: true,
      }));
      app = { ...app, truths: mergeById(app.truths || [], remoteTruths) };
    }
  } catch (e) {
    console.warn("pull module tables", e);
  }

  writeCloudSyncMeta(userId, snapshotUpdatedAt);
  return { status: "updated", data: app };
}

export async function pullCloudData(): Promise<AppData | null> {
  const res = await pullCloudDataSmart();
  return res.status === "updated" ? res.data : null;
}

/**
 * Refreshes activity slices directly from authoritative relational Supabase tables
 * after server-side AI agent writes or 1-click Undo operations.
 */
export async function pullAuthoritativeActivities(
  currentApp: AppData
): Promise<AppData | null> {
  const sb = tryCreateClient();
  if (!sb) return null;
  const { data: auth } = await sb.auth.getSession();
  if (!auth.session?.user) return null;
  const userId = auth.session.user.id;

  const [
    routinesRes,
    customItemsRes,
    exRes,
    softSessRes,
    softWeekRes,
    jourRes,
    panicRes,
    booksRes,
    notesRes,
    readingLogsRes,
    tradingRes,
    sermonRes,
    scriptureRes,
    truthSessRes,
    customTruthsRes,
    bodyMetricsRes,
    raceGoalsRes,
  ] = await Promise.all([
    sb.from("daily_routines").select("*").eq("user_id", userId),
    sb
      .from("routine_items")
      .select("*")
      .eq("user_id", userId)
      .eq("is_custom", true)
      .eq("is_active", true),
    sb.from("exercise_logs").select("*").eq("user_id", userId),
    sb.from("software_sessions").select("*").eq("user_id", userId),
    sb.from("software_weekly").select("*").eq("user_id", userId),
    sb.from("journal_entries").select("*").eq("user_id", userId),
    sb.from("panic_episodes").select("*").eq("user_id", userId),
    sb.from("books").select("*").eq("user_id", userId),
    sb.from("book_notes").select("*").eq("user_id", userId),
    sb.from("reading_logs").select("*").eq("user_id", userId),
    sb.from("trading_entries").select("*").eq("user_id", userId),
    sb.from("sermon_ideas").select("*").eq("user_id", userId),
    sb.from("scripture_logs").select("*").eq("user_id", userId),
    sb.from("truth_sessions").select("*").eq("user_id", userId),
    sb.from("truths").select("*").eq("user_id", userId).eq("is_custom", true),
    sb.from("body_metrics").select("*").eq("user_id", userId),
    sb.from("fitness_race_goals").select("*").eq("user_id", userId),
  ]);

  let next: AppData = { ...currentApp };

  if (routinesRes.data) {
    next = {
      ...next,
      routines: routinesRes.data.map((r) => ({
        id: String(r.id),
        date: String(r.date),
        item_key: String(r.item_key),
        block: r.block as RoutineBlock,
        status: (r.status || "pending") as ItemStatus,
        notes: String(r.notes ?? ""),
      })),
    };
  }

  if (customItemsRes.data) {
    next = {
      ...next,
      custom_routine_items: customItemsRes.data.map((c) => ({
        id: String(c.id),
        key: String(c.item_key),
        block: c.block as RoutineBlock,
        label: String(c.label),
        description: String(c.description ?? ""),
        shareWithPartner: Boolean(c.share_with_partner),
        active: c.is_active !== false,
      })),
    };
  }

  if (exRes.data) {
    const prevById = new Map((next.exercise_logs ?? []).map((e) => [e.id, e]));
    next = {
      ...next,
      exercise_logs: exRes.data.map((e) => {
        const prev = prevById.get(String(e.id));
        return {
          id: String(e.id),
          date: String(e.date),
          minutes: Number(e.minutes ?? 0),
          circuit_done: Boolean(e.circuit_done),
          walk_only: Boolean(e.walk_only),
          rpe: Number(e.rpe ?? 0),
          notes: String(e.notes ?? ""),
          discipline:
            e.discipline === "calisthenics" ||
            e.discipline === "mtb" ||
            e.discipline === "mobility" ||
            e.discipline === "walk" ||
            e.discipline === "other"
              ? e.discipline
              : prev?.discipline,
          session_title:
            e.session_title !== undefined
              ? String(e.session_title ?? "")
              : (prev?.session_title ?? ""),
          routine_id:
            e.routine_id !== undefined
              ? (e.routine_id ? String(e.routine_id) : null)
              : (prev?.routine_id ?? null),
          details:
            e.details !== undefined
              ? (e.details ?? null)
              : (prev?.details ?? null),
        };
      }),
    };
  }

  if (bodyMetricsRes.data) {
    next = {
      ...next,
      body_metrics: bodyMetricsRes.data.map((m) => ({
        id: String(m.id),
        date: String(m.date),
        weight_kg: Number(m.weight_kg),
        body_fat_pct: m.body_fat_pct != null ? Number(m.body_fat_pct) : null,
        waist_cm: m.waist_cm != null ? Number(m.waist_cm) : null,
        notes: String(m.notes ?? ""),
      })),
    };
  }

  if (raceGoalsRes.data) {
    next = {
      ...next,
      fitness_race_goals: raceGoalsRes.data.map((g) => ({
        id: String(g.id),
        title: String(g.title),
        race_date: String(g.race_date),
        target_distance_km: Number(g.target_distance_km ?? 0),
        target_elevation_m: Number(g.target_elevation_m ?? 0),
        location: String(g.location ?? ""),
        notes: String(g.notes ?? ""),
        calendar_event_id: g.calendar_event_id ? String(g.calendar_event_id) : null,
        status:
          g.status === "completed" || g.status === "cancelled" ? g.status : "active",
        created_at: String(g.created_at ?? new Date().toISOString()),
        updated_at: String(g.updated_at ?? new Date().toISOString()),
      })),
    };
  }

  if (softSessRes.data) {
    next = {
      ...next,
      software_sessions: softSessRes.data.map((s) => ({
        id: String(s.id),
        date: String(s.date),
        minutes: Number(s.minutes ?? 0),
        deliverable: String(s.deliverable ?? ""),
        notes: String(s.notes ?? ""),
      })),
    };
  }

  if (softWeekRes.data) {
    next = {
      ...next,
      software_weekly: softWeekRes.data.map((w) => ({
        id: String(w.id),
        week_start: String(w.week_start),
        deliverable_text: String(w.deliverable_text ?? ""),
        done: Boolean(w.done),
      })),
    };
  }

  if (jourRes.data) {
    const existingByDate = new Map((next.journal_entries || []).map((j) => [j.date, j]));
    next = {
      ...next,
      journal_entries: jourRes.data.map((j) => {
        const dateStr = String(j.date);
        const prev = existingByDate.get(dateStr);
        return {
          id: String(j.id),
          date: dateStr,
          title: j.title !== undefined ? String(j.title ?? "") : (prev?.title ?? ""),
          mood:
            j.mood !== undefined
              ? parseJournalMood(j.mood, prev?.mood)
              : (prev?.mood ?? ""),
          gracias: String(j.gracias ?? ""),
          verdad: String(j.verdad ?? ""),
          manana_hare: String(j.manana_hare ?? ""),
          reflection:
            j.reflection !== undefined
              ? String(j.reflection ?? "")
              : (prev?.reflection ?? ""),
          weekly_notes: String(j.weekly_notes ?? ""),
          pinned: j.pinned !== undefined ? Boolean(j.pinned) : Boolean(prev?.pinned),
          updated_at:
            j.updated_at !== undefined
              ? String(j.updated_at ?? "")
              : (prev?.updated_at ?? undefined),
        };
      }),
    };
  }

  if (panicRes.data) {
    next = {
      ...next,
      panic_episodes: panicRes.data
        .map((p) => ({
          id: String(p.id),
          started_at: String(p.started_at ?? new Date().toISOString()),
          intensity_before: Number(p.intensity_before ?? 5),
          intensity_after:
            p.intensity_after !== null && p.intensity_after !== undefined
              ? Number(p.intensity_after)
              : null,
          trigger: String(p.trigger ?? ""),
          helped: String(p.helped ?? ""),
          notes: String(p.notes ?? ""),
          protocol_completed: Boolean(p.protocol_completed),
        }))
        .sort((a, b) => b.started_at.localeCompare(a.started_at)),
    };
  }

  if (booksRes.data) {
    const existingById = new Map((next.books || []).map((b) => [b.id, b]));
    next = {
      ...next,
      books: booksRes.data.map((b) => {
        const prev = existingById.get(String(b.id));
        const active = b.active !== false;
        const status = parseBookStatus(b.status, active, prev?.status);
        return {
          id: String(b.id),
          title: String(b.title),
          author: String(b.author ?? ""),
          notes: String(b.notes ?? ""),
          active: status === "reading",
          status,
          finished_at:
            b.finished_at !== undefined ? (b.finished_at ? String(b.finished_at) : null) : (prev?.finished_at ?? null),
          archived_at:
            b.archived_at !== undefined ? (b.archived_at ? String(b.archived_at) : null) : (prev?.archived_at ?? null),
          sort_order: Number(b.sort_order ?? 0),
        };
      }),
    };
  }

  if (notesRes.data) {
    const existingById = new Map((next.book_notes || []).map((n) => [n.id, n]));
    next = {
      ...next,
      book_notes: notesRes.data
        .map((n) => {
          const prev = existingById.get(String(n.id));
          const createdAt = String(n.created_at ?? new Date().toISOString());
          return {
            id: String(n.id),
            book_id: String(n.book_id),
            title: n.title !== undefined ? String(n.title ?? "") : (prev?.title ?? ""),
            kind: parseBookNoteKind(n.kind, prev?.kind),
            location: n.location !== undefined ? String(n.location ?? "") : (prev?.location ?? ""),
            pinned: n.pinned !== undefined ? Boolean(n.pinned) : Boolean(prev?.pinned),
            content: String(n.content ?? ""),
            created_at: createdAt,
            updated_at: n.updated_at !== undefined ? String(n.updated_at ?? createdAt) : (prev?.updated_at ?? createdAt),
          };
        })
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    };
  }

  if (readingLogsRes.data) {
    next = {
      ...next,
      reading_logs: readingLogsRes.data.map((l) => ({
        id: String(l.id),
        book_id: String(l.book_id),
        date: String(l.date),
        progress_label: String(l.progress_label ?? ""),
        notes: String(l.notes ?? ""),
        filter_keep: l.filter_keep ?? null,
      })),
    };
  }

  if (tradingRes.data) {
    next = {
      ...next,
      trading_entries: tradingRes.data.map((t) => ({
        id: String(t.id),
        date: String(t.date),
        thesis: String(t.thesis ?? ""),
        emotion: Number(t.emotion ?? 0),
        result: String(t.result ?? ""),
        lesson: String(t.lesson ?? ""),
        skipped_reason: String(t.skipped_reason ?? ""),
      })),
    };
  }

  if (sermonRes.data) {
    const existingById = new Map((next.sermon_ideas || []).map((s) => [s.id, s]));
    const remoteIdeas: SermonIdea[] = sermonRes.data.map((s) => {
      const prev = existingById.get(String(s.id));
      return {
        id: String(s.id),
        title: String(s.title),
        book_key: String(s.book_key ?? ""),
        chapter: Number(s.chapter ?? 1),
        verse_start: s.verse_start !== null && s.verse_start !== undefined ? Number(s.verse_start) : null,
        verse_end: s.verse_end !== null && s.verse_end !== undefined ? Number(s.verse_end) : null,
        content: String(s.content ?? ""),
        status: (s.status as SermonIdea["status"]) || "seed",
        source_journal_id:
          s.source_journal_id !== undefined
            ? (s.source_journal_id ? String(s.source_journal_id) : null)
            : (prev?.source_journal_id ?? null),
        source_journal_date:
          s.source_journal_date !== undefined
            ? (s.source_journal_date ? String(s.source_journal_date) : null)
            : (prev?.source_journal_date ?? null),
        created_at: String(s.created_at ?? new Date().toISOString()),
        updated_at: String(s.updated_at ?? new Date().toISOString()),
      };
    });
    next = {
      ...next,
      sermon_ideas: remoteIdeas.sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    };
  }

  if (scriptureRes.data?.length) {
    const map = new Map<string, ScriptureLog>();
    (next.scripture_logs ?? []).forEach((s) => map.set(s.date, s));
    scriptureRes.data.forEach((s) => {
      map.set(String(s.date), {
        id: String(s.id),
        date: String(s.date),
        passage_key: String(s.passage_key ?? ""),
        done: Boolean(s.done),
        highlight_phrase: String(s.highlight_phrase ?? ""),
      });
    });
    next = { ...next, scripture_logs: [...map.values()] };
  }

  if (truthSessRes.data?.length) {
    const remoteSessions: TruthSession[] = truthSessRes.data.map((s) => ({
      id: String(s.id),
      date: String(s.date),
      slot: (s.slot as TruthSession["slot"]) || "morning",
      completed: Boolean(s.completed),
      reps_total: Number(s.reps_total ?? 0),
      truth_ids: Array.isArray(s.truth_ids) ? s.truth_ids.map(String) : [],
    }));
    next = {
      ...next,
      truth_sessions: mergeById(next.truth_sessions ?? [], remoteSessions),
    };
  }

  if (customTruthsRes.data?.length) {
    const remoteTruths: Truth[] = customTruthsRes.data.map((t) => ({
      id: String(t.id),
      text: String(t.text),
      block: (t.block as Truth["block"]) || "A",
      is_active: t.is_active !== false,
      sort_order: Number(t.sort_order ?? 100),
      is_custom: true,
    }));
    next = {
      ...next,
      truths: mergeById(next.truths ?? [], remoteTruths),
    };
  }

  return next;
}

export async function pushCloudData(appData: AppData): Promise<{ ok: boolean; error?: string }> {
  const sb = tryCreateClient();
  if (!sb) return { ok: false, error: "Sin Supabase" };
  // getSession lee la sesión local (sin round-trip de red como getUser)
  const { data: auth } = await sb.auth.getSession();
  if (!auth.session?.user) return { ok: false, error: "Sin sesión" };
  const userId = auth.session.user.id;

  const today = todayISO();
  const prevScore = findPreviousDayScore(appData.daily_scores, today);
  const todayScore = computeDailyScore(appData, today, prevScore);
  const otherScores = (appData.daily_scores ?? []).filter((s) => s.date !== today);
  const payload: AppData = {
    ...appData,
    book_notes: appData.book_notes ?? [],
    books: appData.books ?? [],
    reading_logs: appData.reading_logs ?? [],
    software_sessions: appData.software_sessions ?? [],
    software_weekly: appData.software_weekly ?? [],
    trading_entries: appData.trading_entries ?? [],
    exercise_logs: appData.exercise_logs ?? [],
    journal_entries: appData.journal_entries ?? [],
    daily_scores: [...otherScores, todayScore]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-45),
  };

  const updatedAt = new Date().toISOString();
  const { error } = await sb.from("app_snapshots").upsert({
    user_id: userId,
    data: payload,
    updated_at: updatedAt,
  });

  if (error) return { ok: false, error: error.message };
  writeCloudSyncMeta(userId, updatedAt);

  try {
    await syncAllModuleTables(userId, payload);
  } catch (e) {
    console.warn("syncAllModuleTables", e);
  }

  void sb.from("daily_scores").upsert(
    {
      user_id: userId,
      date: todayScore.date,
      score: todayScore.score,
      delta: todayScore.delta,
      breakdown: todayScore.breakdown,
      reasons_up: todayScore.reasons_up,
      reasons_down: todayScore.reasons_down,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,date" }
  );

  return { ok: true };
}

async function upsertRows(
  table: string,
  rows: Record<string, unknown>[],
  onConflict = "id",
  legacyRows?: Record<string, unknown>[]
) {
  if (!rows.length) return;
  const sb = tryCreateClient();
  if (!sb) return;
  const { error } = await sb.from(table).upsert(rows, { onConflict });
  if (error) {
    if (legacyRows?.length && isMissingColumnError(error)) {
      const { error: fallbackError } = await sb.from(table).upsert(legacyRows, { onConflict });
      if (fallbackError) console.warn(`${table} upsert (legacy fallback)`, fallbackError.message);
      return;
    }
    console.warn(`${table} upsert`, error.message);
  }
}

async function syncAllModuleTables(userId: string, app: AppData) {
  const syncStamp = new Date().toISOString();
  const books = (app.books ?? []).map((b) => {
    const status = parseBookStatus(b.status, b.active !== false);
    return {
      id: b.id,
      user_id: userId,
      title: b.title,
      author: b.author || "",
      notes: b.notes || "",
      active: status === "reading",
      status,
      finished_at: b.finished_at ?? null,
      archived_at: b.archived_at ?? null,
      sort_order: b.sort_order ?? 0,
      updated_at: syncStamp,
    };
  });
  const booksLegacy = (app.books ?? []).map((b) => {
    const status = parseBookStatus(b.status, b.active !== false);
    return {
      id: b.id,
      user_id: userId,
      title: b.title,
      author: b.author || "",
      notes: b.notes || "",
      active: status === "reading",
      sort_order: b.sort_order ?? 0,
      updated_at: syncStamp,
    };
  });
  const bookNotes = (app.book_notes ?? []).map((n) => ({
    id: n.id,
    user_id: userId,
    book_id: n.book_id,
    title: n.title || "",
    kind: parseBookNoteKind(n.kind),
    location: n.location || "",
    pinned: Boolean(n.pinned),
    content: n.content,
    created_at: n.created_at || syncStamp,
    updated_at: n.updated_at || n.created_at || syncStamp,
  }));
  const bookNotesLegacy = (app.book_notes ?? []).map((n) => ({
    id: n.id,
    user_id: userId,
    book_id: n.book_id,
    content: n.content,
    created_at: n.created_at || syncStamp,
  }));

  const readingLogs = (app.reading_logs ?? []).map((l) => ({
    id: l.id,
    user_id: userId,
    book_id: l.book_id,
    date: l.date,
    progress_label: l.progress_label || "",
    notes: l.notes || "",
    filter_keep: l.filter_keep,
  }));

  const softSess = (app.software_sessions ?? []).map((s) => ({
    id: s.id,
    user_id: userId,
    date: s.date,
    minutes: s.minutes || 0,
    deliverable: s.deliverable || "",
    notes: s.notes || "",
  }));

  const softWeek = (app.software_weekly ?? []).map((w) => ({
    id: w.id,
    user_id: userId,
    week_start: w.week_start,
    deliverable_text: w.deliverable_text || "",
    done: !!w.done,
  }));
  // unique (user_id, week_start) — use id conflict

  const trading = (app.trading_entries ?? []).map((t) => ({
    id: t.id,
    user_id: userId,
    date: t.date,
    thesis: t.thesis || "",
    emotion: t.emotion || 0,
    result: t.result || "",
    lesson: t.lesson || "",
    skipped_reason: t.skipped_reason || "",
  }));

  const exercise = (app.exercise_logs ?? []).map((e) => ({
    id: e.id,
    user_id: userId,
    date: e.date,
    minutes: e.minutes || 0,
    circuit_done: !!e.circuit_done,
    walk_only: !!e.walk_only,
    rpe: e.rpe || 0,
    notes: e.notes || "",
    discipline: e.discipline || (e.walk_only ? "walk" : e.circuit_done ? "calisthenics" : "other"),
    session_title: e.session_title || "",
    routine_id: e.routine_id ?? null,
    details: e.details ?? null,
  }));
  const exerciseLegacy = (app.exercise_logs ?? []).map((e) => ({
    id: e.id,
    user_id: userId,
    date: e.date,
    minutes: e.minutes || 0,
    circuit_done: !!e.circuit_done,
    walk_only: !!e.walk_only,
    rpe: e.rpe || 0,
    notes: e.notes || "",
  }));

  const journalByDate = new Map<string, JournalEntry>();
  for (const j of app.journal_entries ?? []) {
    journalByDate.set(j.date, j);
  }
  const uniqueJournals = [...journalByDate.values()];
  const journal = uniqueJournals.map((j) => ({
    user_id: userId,
    date: j.date,
    title: j.title || "",
    mood: parseJournalMood(j.mood),
    gracias: j.gracias || "",
    verdad: j.verdad || "",
    manana_hare: j.manana_hare || "",
    reflection: j.reflection || "",
    weekly_notes: j.weekly_notes || "",
    pinned: Boolean(j.pinned),
    updated_at: j.updated_at || syncStamp,
  }));
  const journalLegacy = uniqueJournals.map((j) => ({
    user_id: userId,
    date: j.date,
    gracias: j.gracias || "",
    verdad: j.verdad || "",
    manana_hare: j.manana_hare || "",
    weekly_notes: j.weekly_notes || "",
  }));

  const panicEpisodes = (app.panic_episodes ?? []).map((p) => ({
    id: p.id,
    user_id: userId,
    started_at: p.started_at || new Date().toISOString(),
    intensity_before: p.intensity_before,
    intensity_after: p.intensity_after ?? null,
    trigger: p.trigger || "",
    helped: p.helped || "",
    notes: p.notes || "",
    protocol_completed: Boolean(p.protocol_completed),
  }));

  const sermonIdeas = (app.sermon_ideas ?? []).map((s) => ({
    id: s.id,
    user_id: userId,
    title: s.title,
    book_key: s.book_key || "",
    chapter: Math.max(1, s.chapter || 1),
    verse_start: s.verse_start ?? null,
    verse_end: s.verse_end ?? null,
    content: s.content || "",
    status: s.status || "seed",
    source_journal_id: s.source_journal_id ?? null,
    source_journal_date: s.source_journal_date ?? null,
    created_at: s.created_at || new Date().toISOString(),
    updated_at: s.updated_at || new Date().toISOString(),
  }));
  const sermonIdeasLegacy = (app.sermon_ideas ?? []).map((s) => ({
    id: s.id,
    user_id: userId,
    title: s.title,
    book_key: s.book_key || "",
    chapter: Math.max(1, s.chapter || 1),
    verse_start: s.verse_start ?? null,
    verse_end: s.verse_end ?? null,
    content: s.content || "",
    status: s.status || "seed",
    created_at: s.created_at || new Date().toISOString(),
    updated_at: s.updated_at || new Date().toISOString(),
  }));

  const scriptureByDate = new Map<string, Record<string, unknown>>();
  for (const s of app.scripture_logs ?? []) {
    scriptureByDate.set(s.date, {
      user_id: userId,
      date: s.date,
      passage_key: s.passage_key || "",
      done: Boolean(s.done),
      highlight_phrase: s.highlight_phrase || "",
    });
  }
  const scriptureLogs = [...scriptureByDate.values()];

  const nowIso = new Date().toISOString();
  const routineDefs = allRoutineItemsFor(app.custom_routine_items).map((item, idx) => ({
    user_id: userId,
    item_key: item.key,
    block: item.block,
    label: item.label,
    description: item.description ?? "",
    sort_order: idx + 1,
    is_active: true,
    is_custom: !BASE_ROUTINE_KEY_SET.has(item.key),
    share_with_partner: Boolean(item.shareWithPartner),
    updated_at: nowIso,
  }));

  // Deduplicate routines by (date, item_key) to satisfy unique(user_id, date, item_key)
  const routinesByKey = new Map<string, Record<string, unknown>>();
  for (const r of app.routines ?? []) {
    routinesByKey.set(`${r.date}::${r.item_key}`, {
      user_id: userId,
      date: r.date,
      item_key: r.item_key,
      block: r.block,
      status: r.status,
      notes: r.notes || "",
      updated_at: nowIso,
    });
  }
  const dailyRoutines = [...routinesByKey.values()];

  const bodyMetrics = (app.body_metrics ?? []).map((m) => ({
    id: m.id,
    user_id: userId,
    date: m.date,
    weight_kg: m.weight_kg,
    body_fat_pct: m.body_fat_pct ?? null,
    waist_cm: m.waist_cm ?? null,
    notes: m.notes || "",
  }));

  const raceGoals = (app.fitness_race_goals ?? []).map((g) => ({
    id: g.id,
    user_id: userId,
    title: g.title,
    race_date: g.race_date,
    target_distance_km: g.target_distance_km || 0,
    target_elevation_m: Math.round(g.target_elevation_m || 0),
    location: g.location || "",
    notes: g.notes || "",
    calendar_event_id: g.calendar_event_id ?? null,
    status: g.status || "active",
    updated_at: g.updated_at || syncStamp,
  }));

  const tasks: Promise<unknown>[] = [
    upsertRows("books", books, "id", booksLegacy),
    upsertRows("book_notes", bookNotes, "id", bookNotesLegacy),
    upsertRows("reading_logs", readingLogs),
    upsertRows("software_sessions", softSess),
    upsertRows("software_weekly", softWeek),
    upsertRows("trading_entries", trading),
    upsertRows("exercise_logs", exercise, "id", exerciseLegacy),
    upsertRows("body_metrics", bodyMetrics),
    upsertRows("fitness_race_goals", raceGoals),
    upsertRows("journal_entries", journal, "user_id,date", journalLegacy),
    upsertRows("panic_episodes", panicEpisodes),
    upsertRows("sermon_ideas", sermonIdeas, "id", sermonIdeasLegacy),
    upsertRows("scripture_logs", scriptureLogs, "user_id,date"),
    upsertRows("routine_items", routineDefs, "user_id,item_key"),
    upsertRows("daily_routines", dailyRoutines, "user_id,date,item_key"),
  ];

  const profileName = app.profile?.name?.trim();
  if (profileName) {
    tasks.push(
      upsertRows(
        "profiles",
        [{ id: userId, name: profileName, updated_at: nowIso }],
        "id"
      )
    );
  }

  await Promise.all(tasks);
}

/**
 * Syncs a single daily routine check directly to Postgres so accountability
 * partners see updates via Realtime immediately without waiting for snapshot debounce.
 */
export async function syncRoutineStatusNow(
  date: string,
  itemKey: string,
  block: RoutineBlock,
  status: ItemStatus,
  notes = ""
): Promise<void> {
  const sb = tryCreateClient();
  if (!sb) return;
  const { data: auth } = await sb.auth.getSession();
  const userId = auth.session?.user?.id;
  if (!userId) return;

  const { error } = await sb.from("daily_routines").upsert(
    {
      user_id: userId,
      date,
      item_key: itemKey,
      block,
      status,
      notes,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,date,item_key" }
  );
  if (error) console.warn("syncRoutineStatusNow", error.message);
}

/** Upserts or archives a user-created custom routine item immediately in Postgres. */
export async function syncCustomRoutineItemNow(params: {
  itemKey: string;
  block: RoutineBlock;
  label: string;
  description?: string;
  shareWithPartner: boolean;
  isActive: boolean;
}): Promise<void> {
  const sb = tryCreateClient();
  if (!sb) return;
  const { data: auth } = await sb.auth.getSession();
  const userId = auth.session?.user?.id;
  if (!userId) return;

  const { error } = await sb.from("routine_items").upsert(
    {
      user_id: userId,
      item_key: params.itemKey,
      block: params.block,
      label: params.label,
      description: params.description ?? "",
      sort_order: 100,
      is_active: params.isActive,
      is_custom: true,
      share_with_partner: params.shareWithPartner,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,item_key" }
  );
  if (error) console.warn("syncCustomRoutineItemNow", error.message);
}

export type DeletableModuleTable =
  | "books"
  | "book_notes"
  | "reading_logs"
  | "exercise_logs"
  | "body_metrics"
  | "fitness_race_goals"
  | "software_sessions"
  | "panic_episodes"
  | "trading_entries"
  | "sermon_ideas"
  | "journal_entries"
  | "truths";

/** Immediately deletes a single row from a normalized Supabase table so reloads never resurrect it. */
export async function deleteModuleRowNow(
  table: DeletableModuleTable,
  id: string
): Promise<void> {
  const sb = tryCreateClient();
  if (!sb) return;
  const { data: auth } = await sb.auth.getSession();
  const userId = auth.session?.user?.id;
  if (!userId) return;

  const { error } = await sb.from(table).delete().eq("id", id).eq("user_id", userId);
  if (error) console.warn(`deleteModuleRowNow(${table})`, error.message);
}

/** Cascades deletion of a book and its dependent notes/logs in Postgres. */
export async function deleteBookCascadeNow(bookId: string): Promise<void> {
  const sb = tryCreateClient();
  if (!sb) return;
  const { data: auth } = await sb.auth.getSession();
  const userId = auth.session?.user?.id;
  if (!userId) return;

  await Promise.all([
    sb.from("book_notes").delete().eq("book_id", bookId).eq("user_id", userId),
    sb.from("reading_logs").delete().eq("book_id", bookId).eq("user_id", userId),
    sb.from("books").delete().eq("id", bookId).eq("user_id", userId),
  ]);
}
