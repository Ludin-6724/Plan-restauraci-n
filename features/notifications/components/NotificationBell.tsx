"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  Bell,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  CreditCard,
  Handshake,
  MessageSquareHeart,
  Sparkles,
  Sunrise,
  TrendingUp,
  X,
} from "lucide-react";
import { useData } from "@/lib/data-context";
import { tryCreateClient } from "@/lib/supabase/client";
import { MORNING_PILLAR_KEYS, ROUTINE_ITEMS } from "@/lib/seeds/content";
import { todayISO, toLocalISODate } from "@/lib/plan-calendar";

type NotificationCategory =
  | "verify"
  | "nudge"
  | "cheer"
  | "comment"
  | "accepted"
  | "reminder"
  | "trading"
  | "calendar"
  | "finance";

interface AppNotificationItem {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  href: string;
  createdAt: string;
  /** True for dynamic local reminders (not persisted as unread badge count) */
  isLocalHint?: boolean;
}

const PILLAR_SET = new Set<string>(MORNING_PILLAR_KEYS);
const LABEL_BY_KEY = new Map(ROUTINE_ITEMS.map((i) => [i.key, i.label]));

function readStorageKey(userId: string): string {
  return `bosque-notif-read:u:${userId}`;
}

function loadReadIds(userId: string): Set<string> {
  try {
    const raw = localStorage.getItem(readStorageKey(userId));
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    return Array.isArray(arr) ? new Set(arr.filter((x): x is string => typeof x === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function persistReadIds(userId: string, set: Set<string>) {
  try {
    // Cap stored IDs to last 200 entries
    const trimmed = [...set].slice(-200);
    localStorage.setItem(readStorageKey(userId), JSON.stringify(trimmed));
  } catch {
    /* ignore */
  }
}

function formatShortTime(iso: string, nowMs: number): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "";
  const mins = Math.max(0, Math.floor((nowMs - ts) / 60000));
  if (mins < 1) return "Ahora";
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} h`;
  return `${Math.floor(hrs / 24)} d`;
}

function subscribeMobileViewport(cb: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia("(max-width: 639px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function getMobileViewportClient(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(max-width: 639px)").matches;
}

function getMobileViewportServer(): boolean {
  return false;
}

export function NotificationBell({
  scope = "app",
}: {
  /** 'app' routes into /rutina?...; 'guest' strictly stays inside /acompanar/[token] */
  scope?: "app" | "guest";
}) {
  const { user, data } = useData();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotificationItem[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() =>
    user ? loadReadIds(user.id) : new Set()
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const isMobileViewport = useSyncExternalStore(
    subscribeMobileViewport,
    getMobileViewportClient,
    getMobileViewportServer
  );

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    const sb = tryCreateClient();
    if (!sb) return;

    const calendarCutoffIso = new Date(Date.now() - 72 * 60 * 60_000).toISOString();
    const financeCutoffIso = new Date(Date.now() - 7 * 24 * 60 * 60_000).toISOString();
    const [invRes, intRes, tradingRes, calendarRes, financeRes] = await Promise.all([
      sb
        .from("routine_invitations")
        .select(
          "id, token, owner_id, owner_display_name, invitee_user_id, invitee_display_name, invitee_email, status, accepted_at, revoked_at"
        )
        .eq("status", "accepted")
        .is("revoked_at", null),
      sb
        .from("routine_interactions")
        .select("id, partnership_id, author_id, target_user_id, date, item_key, kind, body, emoji, created_at")
        .eq("target_user_id", user.id)
        .neq("author_id", user.id)
        .order("created_at", { ascending: false })
        .limit(30),
      scope === "app"
        ? sb
            .from("options_alerts")
            .select("id, title, body, action_url, sent_at, created_at")
            .eq("user_id", user.id)
            .eq("status", "SENT")
            .order("sent_at", { ascending: false })
            .limit(15)
        : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
      scope === "app"
        ? sb
            .from("calendar_events")
            .select("id, title, starts_at, all_day, location, reminded_at, reminder_status")
            .eq("user_id", user.id)
            .eq("status", "CONFIRMED")
            .eq("reminder_status", "SENT")
            .gte("reminded_at", calendarCutoffIso)
            .order("reminded_at", { ascending: false })
            .limit(15)
        : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
      scope === "app"
        ? sb
            .from("finance_reminder_log")
            .select("id, title, body, action_url, sent_at")
            .eq("user_id", user.id)
            .eq("status", "SENT")
            .gte("sent_at", financeCutoffIso)
            .order("sent_at", { ascending: false })
            .limit(15)
        : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    ]);

    const partnerships = invRes.data ?? [];
    const partnerById = new Map(partnerships.map((p) => [p.id as string, p]));
    const list: AppNotificationItem[] = [];

    for (const row of intRes.data ?? []) {
      const p = partnerById.get(row.partnership_id as string);
      if (!p) continue;

      const senderIsOwner = row.author_id === p.owner_id;
      const senderName = senderIsOwner
        ? p.owner_display_name || "Tu acompañante"
        : p.invitee_display_name || p.invitee_email?.split("@")[0] || "Tu acompañante";

      const itemKey = (row.item_key as string | null) ?? null;
      const itemLabel = itemKey ? LABEL_BY_KEY.get(itemKey) : null;
      const kind = row.kind as "verify" | "nudge" | "cheer" | "comment";

      let href = `/acompanar/${p.token}`;
      if (scope === "app" && p.owner_id === user.id) {
        if (kind === "comment") {
          href = "/rutina?tab=acompanamiento";
        } else if (itemKey && PILLAR_SET.has(itemKey)) {
          href = `/rutina?pilar=${encodeURIComponent(itemKey)}`;
        } else if (kind === "verify" || kind === "nudge") {
          href = "/rutina";
        } else {
          href = "/rutina?tab=acompanamiento";
        }
      }

      let title = `Aviso de ${senderName}`;
      let body = (row.body as string) || "";

      if (kind === "verify") {
        title = `${senderName} te dio OK ✓`;
        body = itemLabel
          ? `Visto bueno en «${itemLabel}»`
          : body || "Visto bueno en tu rutina del día";
      } else if (kind === "nudge") {
        title = `${senderName} te anima 💪`;
        body = itemLabel
          ? `Completa «${itemLabel}» hoy`
          : body || "¡Ánimo para completar tus pilares de hoy!";
      } else if (kind === "cheer") {
        title = `${row.emoji || "👏"} Ánimo de ${senderName}`;
        body = body || "¡Sigue firme con tu rutina!";
      } else if (kind === "comment") {
        title = `Nota de ${senderName}`;
        body = body || "Te dejó un comentario en tu rutina";
      }

      list.push({
        id: `int:${row.id}`,
        category: kind,
        title,
        body,
        href,
        createdAt: row.created_at as string,
      });
    }

    // Accepted invitations (for owner)
    if (scope === "app") {
      for (const p of partnerships) {
        if (p.owner_id === user.id && p.accepted_at) {
          const inviteeName =
            p.invitee_display_name || p.invitee_email?.split("@")[0] || "Tu acompañante";
          list.push({
            id: `acc:${p.id}`,
            category: "accepted",
            title: `${inviteeName} aceptó tu invitación`,
            body: "Ya pueden ver sus rutinas y darse OK ✓ en vivo.",
            href: "/rutina?tab=acompanamiento",
            createdAt: p.accepted_at as string,
          });
        }
      }
    }

    // Sent options-trading alerts & reminders (for owner inside app)
    if (scope === "app") {
      for (const row of tradingRes.data ?? []) {
        list.push({
          id: `opt:${String(row.id)}`,
          category: "trading",
          title: String(row.title ?? "Alerta de trading"),
          body: String(row.body ?? ""),
          href: String(row.action_url || "/trading"),
          createdAt: String(row.sent_at || row.created_at || new Date().toISOString()),
        });
      }

      for (const ev of calendarRes.data ?? []) {
        const startDate = new Date(String(ev.starts_at));
        const dateKey = Number.isNaN(startDate.getTime())
          ? todayISO()
          : toLocalISODate(startDate);
        const timeStr = Boolean(ev.all_day) || Number.isNaN(startDate.getTime())
          ? "Todo el día"
          : new Intl.DateTimeFormat("es-MX", {
              hour: "2-digit",
              minute: "2-digit",
            }).format(startDate);
        const loc = String(ev.location ?? "").trim();
        list.push({
          id: `cal:${String(ev.id)}`,
          category: "calendar",
          title: `📅 ${String(ev.title ?? "Recordatorio")}`,
          body: loc ? `${timeStr} · ${loc}` : `Agenda · ${timeStr}`,
          href: `/calendario?date=${encodeURIComponent(dateKey)}&event=${encodeURIComponent(String(ev.id))}`,
          createdAt: String(ev.reminded_at || ev.starts_at || new Date().toISOString()),
        });
      }

      for (const fin of financeRes.data ?? []) {
        list.push({
          id: `fin:${String(fin.id)}`,
          category: "finance",
          title: String(fin.title ?? "Aviso financiero"),
          body: String(fin.body ?? ""),
          href: String(fin.action_url || "/finanzas"),
          createdAt: String(fin.sent_at || new Date().toISOString()),
        });
      }
    }

    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    setItems(list.slice(0, 25));
    setNowMs(Date.now());
  }, [user, scope]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    let cleanupChannel: (() => void) | null = null;

    const startNotifications = () => {
      if (!active) return;
      setReadIds(loadReadIds(user.id));
      void fetchNotifications();

      const sb = tryCreateClient();
      if (!sb) return;
      const channel = sb
        .channel(`bell:${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "routine_interactions",
            filter: `target_user_id=eq.${user.id}`,
          },
          () => {
            if (active) void fetchNotifications();
          }
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "routine_invitations",
            filter: `owner_id=eq.${user.id}`,
          },
          () => {
            if (active) void fetchNotifications();
          }
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "options_alerts",
            filter: `user_id=eq.${user.id}`,
          },
          () => {
            if (active) void fetchNotifications();
          }
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "calendar_events",
            filter: `user_id=eq.${user.id}`,
          },
          () => {
            if (active) void fetchNotifications();
          }
        )
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "finance_reminder_log",
            filter: `user_id=eq.${user.id}`,
          },
          () => {
            if (active) void fetchNotifications();
          }
        )
        .subscribe();

      cleanupChannel = () => {
        void sb.removeChannel(channel);
      };
    };

    // Defer the 5 notification queries + Realtime WebSocket until browser idle
    // so they never contend with Dashboard first paint.
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let cancelIdle: (() => void) | null = null;
    if (w.requestIdleCallback) {
      const idleId = w.requestIdleCallback(startNotifications, { timeout: 1400 });
      cancelIdle = () => w.cancelIdleCallback?.(idleId);
    } else {
      const timerId = window.setTimeout(startNotifications, 800);
      cancelIdle = () => window.clearTimeout(timerId);
    }

    return () => {
      active = false;
      cancelIdle?.();
      cleanupChannel?.();
    };
  }, [user, fetchNotifications]);

  // Close on outside click/touch or Escape
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: Event) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!panelRef.current || !panelRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Contextual reminder hint for owner if morning pillars are still pending today
  const localReminder = useMemo<AppNotificationItem | null>(() => {
    if (scope !== "app" || !user) return null;
    const today = todayISO();
    const todayMap = new Map(
      data.routines.filter((r) => r.date === today).map((r) => [r.item_key, r.status])
    );
    const pendingKey = MORNING_PILLAR_KEYS.find((k) => todayMap.get(k) !== "done");
    if (!pendingKey) return null;
    const doneCount = MORNING_PILLAR_KEYS.filter((k) => todayMap.get(k) === "done").length;
    return {
      id: `local:pillars:${today}`,
      category: "reminder",
      title:
        doneCount === 0
          ? "Inicia tus 5 Pilares de hoy"
          : `Te faltan ${5 - doneCount} pilares hoy`,
      body: `Siguiente: ${LABEL_BY_KEY.get(pendingKey) || "Ritual matutino"}`,
      href: `/rutina?pilar=${encodeURIComponent(pendingKey)}`,
      createdAt: new Date().toISOString(),
      isLocalHint: true,
    };
  }, [scope, user, data.routines]);

  const unreadCount = useMemo(
    () => items.filter((i) => !readIds.has(i.id)).length,
    [items, readIds]
  );

  const markRead = (id: string) => {
    if (!user) return;
    setReadIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      persistReadIds(user.id, next);
      return next;
    });
  };

  const markAllRead = () => {
    if (!user) return;
    setReadIds((prev) => {
      const next = new Set(prev);
      items.forEach((i) => next.add(i.id));
      persistReadIds(user.id, next);
      return next;
    });
  };

  const handleOpenItem = (item: AppNotificationItem) => {
    if (!item.isLocalHint) {
      markRead(item.id);
    }
    setOpen(false);
    router.push(item.href);
  };

  if (!user) return null;

  const panelContent = (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Centro de notificaciones"
      className={
        isMobileViewport
          ? "fixed inset-x-3 top-14 z-[85] rounded-2xl border border-line bg-canvas/98 backdrop-blur-xl shadow-2xl overflow-hidden"
          : "absolute right-0 mt-2 w-[360px] max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-canvas/98 backdrop-blur-xl shadow-2xl z-[80] overflow-hidden"
      }
    >
      <div className="px-3.5 py-2.5 border-b border-line flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-ink">Notificaciones</p>
          <p className="text-[11px] text-subtle">
            {unreadCount > 0
              ? `${unreadCount} sin leer · toca para ir directo`
              : "Al día · toca cualquiera para abrir"}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              title="Marcar todas como leídas"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-primary-bright hover:bg-primary/12 transition"
            >
              <CheckCheck size={13} />
              Leídas
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Cerrar notificaciones"
            className="p-1.5 rounded-lg text-muted hover:text-ink"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="max-h-[min(70dvh,calc(100dvh-9.5rem))] overflow-y-auto divide-y divide-line">
        {localReminder && (
          <button
            type="button"
            onClick={() => handleOpenItem(localReminder)}
            className="w-full text-left px-3.5 py-3 bg-primary/10 hover:bg-primary/16 transition flex items-start gap-2.5"
          >
            <span className="mt-0.5 text-primary-bright shrink-0">
              <Sunrise size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-ink">{localReminder.title}</p>
              <p className="text-xs text-muted truncate mt-0.5">{localReminder.body}</p>
            </div>
            <span className="text-[10px] text-primary-bright font-medium shrink-0 mt-0.5">
              Ir →
            </span>
          </button>
        )}

        {items.length === 0 ? (
          <div className="px-4 py-8 text-center space-y-1">
            <Bell size={20} className="mx-auto text-subtle opacity-70" />
            <p className="text-xs font-medium text-ink">Sin avisos todavía</p>
            <p className="text-[11px] text-subtle">
              Aquí verás los OK ✓, ánimos, recordatorios y notas en tiempo real.
            </p>
          </div>
        ) : (
          items.map((item) => {
            const unread = !readIds.has(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleOpenItem(item)}
                className={`w-full text-left px-3.5 py-3 transition flex items-start gap-2.5 hover:bg-surface-soft/70 ${
                  unread ? "bg-primary/8" : ""
                }`}
              >
                <span className="mt-0.5 shrink-0">
                  <CategoryIcon category={item.category} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-ink truncate">
                      {item.title}
                    </p>
                    <span className="text-[10px] text-subtle shrink-0">
                      {formatShortTime(item.createdAt, nowMs)}
                    </span>
                  </div>
                  <p className="text-xs text-muted line-clamp-2 mt-0.5 leading-snug">
                    {item.body}
                  </p>
                </div>
                {unread && (
                  <span
                    className="w-2 h-2 rounded-full bg-primary-bright shrink-0 mt-1.5"
                    aria-label="No leída"
                  />
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setNowMs(Date.now());
        }}
        aria-label={
          unreadCount > 0
            ? `Notificaciones (${unreadCount} sin leer)`
            : "Notificaciones"
        }
        aria-expanded={open}
        className="relative inline-flex items-center justify-center w-9 h-9 rounded-xl border border-line bg-surface-raised/90 text-muted hover:text-ink hover:border-primary/50 transition active:scale-95"
      >
        <Bell size={17} className={unreadCount > 0 ? "text-primary-bright" : ""} />
        {unreadCount > 0 && (
          <span
            className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-on-primary text-[10px] font-bold flex items-center justify-center shadow-sm"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open &&
        (isMobileViewport && typeof document !== "undefined"
          ? createPortal(
              <>
                <div
                  aria-hidden="true"
                  onClick={() => setOpen(false)}
                  className="fixed inset-0 z-[84] bg-scrim backdrop-blur-[1px]"
                />
                {panelContent}
              </>,
              document.body
            )
          : panelContent)}
    </div>
  );
}

function CategoryIcon({ category }: { category: NotificationCategory }) {
  switch (category) {
    case "verify":
      return <CheckCircle2 size={16} className="text-primary-bright" />;
    case "nudge":
      return <Bell size={16} className="text-warning" />;
    case "cheer":
      return <Sparkles size={16} className="text-primary-bright" />;
    case "comment":
      return <MessageSquareHeart size={16} className="text-primary-bright" />;
    case "accepted":
      return <Handshake size={16} className="text-primary-bright" />;
    case "trading":
      return <TrendingUp size={16} className="text-warning" />;
    case "calendar":
      return <CalendarClock size={16} className="text-primary-bright" />;
    case "finance":
      return <CreditCard size={16} className="text-warning" />;
    default:
      return <Sunrise size={16} className="text-primary-bright" />;
  }
}
