"use client";

import type {
  AppData,
  Book,
  BookNote,
  ExerciseLog,
  ItemStatus,
  JournalEntry,
  ReadingLog,
  RoutineEntry,
  SoftwareSession,
  SoftwareWeekly,
  TradingEntry,
} from "@/lib/types";
import { tryCreateClient } from "./client";
import { computeDailyScore } from "@/lib/scoring";
import { todayISO } from "@/lib/plan-calendar";
import { migrateData } from "@/lib/storage";
import {
  BASE_ROUTINE_KEY_SET,
  allRoutineItemsFor,
  type RoutineBlock,
} from "@/lib/seeds/content";

function mergeById<T extends { id: string }>(local: T[], remote: T[]): T[] {
  const map = new Map<string, T>();
  local.forEach((x) => map.set(x.id, x));
  remote.forEach((x) => map.set(x.id, x));
  return [...map.values()];
}

export async function pullCloudData(): Promise<AppData | null> {
  const sb = tryCreateClient();
  if (!sb) return null;
  // getSession lee la sesión local (sin round-trip de red como getUser)
  const { data: auth } = await sb.auth.getSession();
  if (!auth.session?.user) return null;
  const userId = auth.session.user.id;

  const { data, error } = await sb
    .from("app_snapshots")
    .select("data")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("pullCloudData", error);
    return null;
  }

  let app = data?.data ? migrateData(data.data as AppData) : null;
  if (!app) return null;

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
    ] = await Promise.all([
      sb.from("books").select("*").eq("user_id", userId),
      sb.from("book_notes").select("*").eq("user_id", userId),
      sb.from("reading_logs").select("*").eq("user_id", userId),
      sb.from("software_sessions").select("*").eq("user_id", userId),
      sb.from("software_weekly").select("*").eq("user_id", userId),
      sb.from("trading_entries").select("*").eq("user_id", userId),
      sb.from("exercise_logs").select("*").eq("user_id", userId),
      sb.from("journal_entries").select("*").eq("user_id", userId),
      sb.from("daily_routines").select("*").eq("user_id", userId),
    ]);

    if (booksRes.data?.length) {
      const books: Book[] = booksRes.data.map((b) => ({
        id: b.id,
        title: b.title,
        author: b.author ?? "",
        notes: b.notes ?? "",
        active: b.active ?? true,
        sort_order: b.sort_order ?? 0,
      }));
      app = { ...app, books: mergeById(app.books || [], books) };
    }

    if (notesRes.data?.length) {
      const book_notes: BookNote[] = notesRes.data.map((n) => ({
        id: n.id,
        book_id: n.book_id,
        content: n.content ?? "",
        created_at: n.created_at ?? new Date().toISOString(),
      }));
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
      const exercise_logs: ExerciseLog[] = exRes.data.map((e) => ({
        id: e.id,
        date: e.date,
        minutes: e.minutes ?? 0,
        circuit_done: !!e.circuit_done,
        walk_only: !!e.walk_only,
        rpe: e.rpe ?? 0,
        notes: e.notes ?? "",
      }));
      app = {
        ...app,
        exercise_logs: mergeById(app.exercise_logs || [], exercise_logs),
      };
    }

    if (jourRes.data?.length) {
      const journal_entries: JournalEntry[] = jourRes.data.map((j) => ({
        id: j.id,
        date: j.date,
        gracias: j.gracias ?? "",
        verdad: j.verdad ?? "",
        manana_hare: j.manana_hare ?? "",
        weekly_notes: j.weekly_notes ?? "",
      }));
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
  } catch (e) {
    console.warn("pull module tables", e);
  }

  return app;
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

  const [routinesRes, customItemsRes, exRes, softSessRes, softWeekRes, jourRes] =
    await Promise.all([
      sb.from("daily_routines").select("*").eq("user_id", userId),
      sb
        .from("routine_items")
        .select("*")
        .eq("user_id", userId)
        .eq("is_custom", true),
      sb.from("exercise_logs").select("*").eq("user_id", userId),
      sb.from("software_sessions").select("*").eq("user_id", userId),
      sb.from("software_weekly").select("*").eq("user_id", userId),
      sb.from("journal_entries").select("*").eq("user_id", userId),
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
        shareWithPartner: false,
        active: c.is_active !== false,
      })),
    };
  }

  if (exRes.data) {
    next = {
      ...next,
      exercise_logs: exRes.data.map((e) => ({
        id: String(e.id),
        date: String(e.date),
        minutes: Number(e.minutes ?? 0),
        circuit_done: Boolean(e.circuit_done),
        walk_only: Boolean(e.walk_only),
        rpe: Number(e.rpe ?? 0),
        notes: String(e.notes ?? ""),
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
    next = {
      ...next,
      journal_entries: jourRes.data.map((j) => ({
        id: String(j.id),
        date: String(j.date),
        gracias: String(j.gracias ?? ""),
        verdad: String(j.verdad ?? ""),
        manana_hare: String(j.manana_hare ?? ""),
        weekly_notes: String(j.weekly_notes ?? ""),
      })),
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
  const prev = appData.daily_scores?.find((s) => s.date < today);
  const todayScore = computeDailyScore(appData, today, prev?.score ?? null);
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

  const { error } = await sb.from("app_snapshots").upsert({
    user_id: userId,
    data: payload,
    updated_at: new Date().toISOString(),
  });

  if (error) return { ok: false, error: error.message };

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
  onConflict = "id"
) {
  if (!rows.length) return;
  const sb = tryCreateClient();
  if (!sb) return;
  const { error } = await sb.from(table).upsert(rows, { onConflict });
  if (error) console.warn(`${table} upsert`, error.message);
}

async function syncAllModuleTables(userId: string, app: AppData) {
  const books = (app.books ?? []).map((b) => ({
    id: b.id,
    user_id: userId,
    title: b.title,
    author: b.author || "",
    notes: b.notes || "",
    active: b.active !== false,
    sort_order: b.sort_order ?? 0,
    updated_at: new Date().toISOString(),
  }));
  const bookNotes = (app.book_notes ?? []).map((n) => ({
    id: n.id,
    user_id: userId,
    book_id: n.book_id,
    content: n.content,
    created_at: n.created_at || new Date().toISOString(),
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
  }));

  const journal = (app.journal_entries ?? []).map((j) => ({
    id: j.id,
    user_id: userId,
    date: j.date,
    gracias: j.gracias || "",
    verdad: j.verdad || "",
    manana_hare: j.manana_hare || "",
    weekly_notes: j.weekly_notes || "",
  }));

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

  const tasks: Promise<unknown>[] = [
    upsertRows("books", books),
    upsertRows("book_notes", bookNotes),
    upsertRows("reading_logs", readingLogs),
    upsertRows("software_sessions", softSess),
    upsertRows("software_weekly", softWeek),
    upsertRows("trading_entries", trading),
    upsertRows("exercise_logs", exercise),
    upsertRows("journal_entries", journal),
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
