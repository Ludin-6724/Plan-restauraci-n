"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  BellRing,
  Briefcase,
  CalendarClock,
  CheckCheck,
  Compass,
  CreditCard,
  Smartphone,
  X,
} from "lucide-react";
import { useData } from "@/lib/data-context";
import { tryCreateClient } from "@/lib/supabase/client";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import {
  clearAppBadgeBestEffort,
  detectPushEnvironment,
  getExistingPushRegistration,
  notifyPushSubscriptionChanged,
  subscribeDeviceToPush,
  subscribePushStatusChanged,
} from "@/features/notifications/push-client";

interface FinanceReminderNotification {
  id: string;
  title: string;
  body: string;
  href: string;
  createdAt: string;
}

function readStorageKey(userId: string): string {
  return `colibri-fin-notif-read:u:${userId}`;
}

function loadReadIds(userId: string): Set<string> {
  try {
    const raw = localStorage.getItem(readStorageKey(userId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? new Set(parsed.filter((x): x is string => typeof x === "string"))
      : new Set();
  } catch {
    return new Set();
  }
}

function persistReadIds(userId: string, set: Set<string>) {
  try {
    localStorage.setItem(readStorageKey(userId), JSON.stringify([...set].slice(-120)));
  } catch {
    /* ignore */
  }
}

function stripDecorativeEmojis(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\u{2600}-\u{27BF}]\uFE0F?\s*/gu, "")
    .trim();
}

function renderNotificationIcon(item: FinanceReminderNotification) {
  const lower = item.title.toLowerCase();
  if (lower.includes("sobregiro") || lower.includes("atrasado") || lower.includes("hoy vence")) {
    return (
      <span className="mt-0.5 shrink-0 text-danger-text">
        <AlertTriangle size={15} aria-hidden="true" />
      </span>
    );
  }
  if (item.href.includes("tab=cobrar") || lower.includes("cobro")) {
    return (
      <span className="mt-0.5 shrink-0 text-success">
        <Briefcase size={15} aria-hidden="true" />
      </span>
    );
  }
  if (item.href.includes("tab=estrategia") || lower.includes("plan financiero")) {
    return (
      <span className="mt-0.5 shrink-0 text-primary-bright">
        <Compass size={15} aria-hidden="true" />
      </span>
    );
  }
  if (item.href.includes("tab=calendario")) {
    return (
      <span className="mt-0.5 shrink-0 text-primary-bright">
        <CalendarClock size={15} aria-hidden="true" />
      </span>
    );
  }
  if (
    item.href.includes("cierre-semanal") ||
    lower.includes("corta ") ||
    lower.includes("semana")
  ) {
    return (
      <span className="mt-0.5 shrink-0 text-primary-bright">
        <CalendarClock size={15} aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="mt-0.5 shrink-0 text-warning">
      <CreditCard size={15} aria-hidden="true" />
    </span>
  );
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

function subscribeMobile(cb: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia("(max-width: 639px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

const getMobileClient = () =>
  typeof window !== "undefined" && Boolean(window.matchMedia?.("(max-width: 639px)").matches);
const getMobileServer = () => false;

/**
 * Finance-only notification inbox for Colibrí Finanzas SaaS customers.
 * Queries ONLY `finance_reminder_log` (never touches Bosque tables).
 * Uses native top-layer `<dialog>` via `FinanceModalFrame` on mobile to prevent z-index
 * collisions and guarantee focus trapping, and a focus-managed popover on desktop.
 */
export function FinanceNotificationBell() {
  const { user } = useData();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<FinanceReminderNotification[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() =>
    user ? loadReadIds(user.id) : new Set()
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pushEnv] = useState(() => detectPushEnvironment());
  const [pushChecked, setPushChecked] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushPermission, setPushPermission] = useState<
    NotificationPermission | "unsupported"
  >(() =>
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported"
  );
  const [pushPublicKey, setPushPublicKey] = useState<string | null>(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null
  );
  const [pushBusy, setPushBusy] = useState(false);
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const isMobile = useSyncExternalStore(subscribeMobile, getMobileClient, getMobileServer);

  const closeDesktopPopover = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) {
      window.requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  const fetchReminders = useCallback(async () => {
    if (!user) return;
    const sb = tryCreateClient();
    if (!sb) return;

    const cutoffIso = new Date(Date.now() - 14 * 24 * 60 * 60_000).toISOString();
    const [{ data: finRows }, { data: calRows }] = await Promise.all([
      sb
        .from("finance_reminder_log")
        .select("id, title, body, action_url, sent_at")
        .eq("user_id", user.id)
        .eq("status", "SENT")
        .gte("sent_at", cutoffIso)
        .order("sent_at", { ascending: false })
        .limit(20),
      sb
        .from("calendar_events")
        .select("id, title, starts_at, all_day, location, reminded_at")
        .eq("user_id", user.id)
        .eq("status", "CONFIRMED")
        .eq("reminder_status", "SENT")
        .gte("reminded_at", cutoffIso)
        .order("reminded_at", { ascending: false })
        .limit(15),
    ]);

    const mappedFinance: FinanceReminderNotification[] = (finRows ?? []).map((row) => ({
      id: `fin:${String(row.id)}`,
      title: stripDecorativeEmojis(String(row.title ?? "Aviso financiero")) || "Aviso financiero",
      body: stripDecorativeEmojis(String(row.body ?? "")),
      href:
        typeof row.action_url === "string" && row.action_url.startsWith("/finanzas")
          ? row.action_url
          : "/finanzas",
      createdAt: String(row.sent_at ?? new Date().toISOString()),
    }));

    const mappedCalendar: FinanceReminderNotification[] = (calRows ?? []).map((row) => {
      const startsAt = String(row.starts_at ?? new Date().toISOString());
      const dt = new Date(startsAt);
      const dateKey = Number.isNaN(dt.getTime())
        ? startsAt.slice(0, 10)
        : `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      const timeLabel = row.all_day
        ? "Todo el día"
        : Number.isNaN(dt.getTime())
          ? ""
          : dt.toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit" });
      const loc = typeof row.location === "string" ? row.location.trim() : "";
      const bodyParts = ["Recordatorio de calendario", timeLabel, loc].filter(Boolean);
      return {
        id: `cal:${String(row.id)}`,
        title: stripDecorativeEmojis(String(row.title ?? "Evento de calendario")) || "Evento de calendario",
        body: bodyParts.join(" · "),
        href: `/finanzas?tab=calendario&date=${encodeURIComponent(dateKey)}&event=${encodeURIComponent(String(row.id))}`,
        createdAt: String(row.reminded_at ?? startsAt),
      };
    });

    const combined = [...mappedFinance, ...mappedCalendar]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 25);

    setItems(combined);
    setNowMs(Date.now());
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void (async () => {
      if (!active) return;
      setReadIds(loadReadIds(user.id));
      await fetchReminders();
    })();

    const sb = tryCreateClient();
    if (!sb) return;
    const channel = sb
      .channel(`fin-bell:${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "finance_reminder_log",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          if (active) void fetchReminders();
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
          if (active) void fetchReminders();
        }
      )
      .subscribe();

    return () => {
      active = false;
      void sb.removeChannel(channel);
    };
  }, [user, fetchReminders]);

  useEffect(() => {
    if (!open || !user) return;
    clearAppBadgeBestEffort();
    let cancelled = false;
    (async () => {
      try {
        if (!pushPublicKey) {
          const res = await fetch("/api/push/subscribe", { cache: "no-store" });
          if (res.ok && !cancelled) {
            const json = (await res.json()) as { publicKey?: string | null };
            if (json.publicKey) setPushPublicKey(json.publicKey);
          }
        }
        if (pushEnv.status === "supported") {
          const reg = await getExistingPushRegistration();
          const sub = await reg?.pushManager.getSubscription();
          if (!cancelled) {
            setPushSubscribed(Boolean(sub));
            if (typeof Notification !== "undefined") {
              setPushPermission(Notification.permission);
            }
          }
        }
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setPushChecked(true);
      }
    })();
    const unsubscribeStatus = subscribePushStatusChanged(() => {
      if (pushEnv.status !== "supported" || cancelled) return;
      void (async () => {
        try {
          const reg = await getExistingPushRegistration();
          const sub = await reg?.pushManager.getSubscription();
          if (!cancelled) setPushSubscribed(Boolean(sub));
        } catch {
          /* ignore */
        }
      })();
    });
    return () => {
      cancelled = true;
      unsubscribeStatus();
    };
  }, [open, user, pushEnv.status, pushPublicKey]);

  const handleEnablePushFromBell = async () => {
    if (pushEnv.status !== "supported" || pushBusy) return;
    const vapidKey = pushPublicKey || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
    if (!vapidKey) {
      setPushStatusMsg("Falta configurar VAPID en el servidor.");
      return;
    }
    setPushBusy(true);
    setPushStatusMsg(null);
    try {
      // Must be invoked synchronously inside the click handler for iOS WebKit
      const perm = await Notification.requestPermission();
      setPushPermission(perm);
      if (perm !== "granted") {
        setPushStatusMsg(
          pushEnv.isIos && pushEnv.isStandalone
            ? "Actívalas en iPhone → Configuración → Notificaciones → Finanzas."
            : "Activa las notificaciones en los ajustes del navegador."
        );
        return;
      }
      const res = await subscribeDeviceToPush(vapidKey);
      if (!res.ok) {
        setPushStatusMsg(res.error);
        return;
      }
      setPushSubscribed(true);
      setPushStatusMsg("✓ Avisos push activados en este dispositivo.");
      notifyPushSubscriptionChanged();
    } catch (e) {
      setPushStatusMsg(
        e instanceof Error ? e.message : "No se pudieron activar las notificaciones."
      );
    } finally {
      setPushBusy(false);
    }
  };

  useEffect(() => {
    if (!open || isMobile) return;
    window.requestAnimationFrame(() => closeBtnRef.current?.focus());

    const onPointerDown = (e: Event) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!panelRef.current || !panelRef.current.contains(target))
      ) {
        closeDesktopPopover(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeDesktopPopover(true);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, isMobile, closeDesktopPopover]);

  const unreadCount = useMemo(
    () => items.filter((i) => !readIds.has(i.id)).length,
    [items, readIds]
  );

  const markAllRead = () => {
    if (!user) return;
    clearAppBadgeBestEffort();
    setReadIds((prev) => {
      const next = new Set(prev);
      items.forEach((i) => next.add(i.id));
      persistReadIds(user.id, next);
      return next;
    });
  };

  const handleOpenItem = (item: FinanceReminderNotification) => {
    if (user) {
      setReadIds((prev) => {
        if (prev.has(item.id)) return prev;
        const next = new Set(prev);
        next.add(item.id);
        persistReadIds(user.id, next);
        return next;
      });
    }
    setOpen(false);
    router.push(item.href, { scroll: false });
  };

  if (!user) return null;

  const pushPromptBanner =
    pushChecked && !pushSubscribed ? (
      pushEnv.status === "supported" ? (
        <div className="border-b border-line bg-primary/8 px-4 py-3 space-y-2">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2 min-w-0">
              <BellRing
                size={15}
                className="text-primary-bright shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink">
                  Recibe estos avisos en tu celular
                </p>
                <p className="text-[11px] text-muted leading-snug mt-0.5">
                  {pushPermission === "denied"
                    ? pushEnv.isIos && pushEnv.isStandalone
                      ? "Están bloqueadas en iOS: ve a Configuración → Notificaciones → Finanzas."
                      : "Las notificaciones están bloqueadas en este navegador."
                    : "Activa alertas push para cortes de tarjeta, vencimientos y cobros."}
                </p>
              </div>
            </div>
            {pushPermission !== "denied" && (
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => void handleEnablePushFromBell()}
                className="btn-primary min-h-10 sm:min-h-8 shrink-0 px-3 text-[11px] font-semibold cursor-pointer"
              >
                {pushBusy ? "Activando…" : "Activar"}
              </button>
            )}
          </div>
          {pushStatusMsg && (
            <p className="text-[11px] text-primary-bright">{pushStatusMsg}</p>
          )}
        </div>
      ) : pushEnv.status === "ios_needs_install" ||
        pushEnv.status === "ios_in_app_browser" ? (
        <div className="border-b border-line bg-surface-soft/70 px-4 py-2.5 flex items-start gap-2">
          <Smartphone
            size={14}
            className="text-primary-bright shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <p className="text-[11px] text-muted leading-snug">
            <strong className="text-ink">Alertas en iPhone:</strong> abre en Safari →{" "}
            <strong className="text-ink">Compartir → Agregar a inicio</strong> y entra
            desde el ícono para activar notificaciones push.
          </p>
        </div>
      ) : null
    ) : pushStatusMsg ? (
      <div
        role="status"
        aria-live="polite"
        className="border-b border-line bg-primary/8 px-4 py-2 text-xs font-medium text-primary-bright"
      >
        {pushStatusMsg}
      </div>
    ) : null;

  const listBody =
    items.length === 0 ? (
      <>
        {pushPromptBanner}
        <div className="px-4 py-8 text-center space-y-1.5">
          <Bell size={20} className="mx-auto text-subtle opacity-70" aria-hidden="true" />
          <p className="text-xs font-medium text-ink">Todo al día</p>
          <p className="text-[11px] text-subtle">
            Aquí verás tus recordatorios de corte de tarjeta, vencimientos y resumen semanal.
          </p>
        </div>
      </>
    ) : (
      <>
        {pushPromptBanner}
        <div className="divide-y divide-line">
          {items.map((item) => {
            const unread = !readIds.has(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleOpenItem(item)}
                className={`w-full text-left px-4 py-3 transition flex items-start gap-2.5 hover:bg-hover cursor-pointer ${
                  unread ? "bg-primary/8" : ""
                }`}
              >
                {renderNotificationIcon(item)}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-ink truncate">{item.title}</p>
                    <span className="text-[10px] text-subtle shrink-0 tabular-nums">
                      {formatShortTime(item.createdAt, nowMs)}
                    </span>
                  </div>
                  <p className="text-xs text-muted line-clamp-2 mt-0.5 leading-snug">
                    {item.body}
                  </p>
                </div>
                {unread && (
                  <>
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full bg-brand-accent shrink-0 mt-1.5"
                    />
                    <span className="sr-only">Sin leer</span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </>
    );

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setNowMs(Date.now());
        }}
        aria-label={
          unreadCount > 0
            ? `Avisos financieros (${unreadCount} sin leer)`
            : "Avisos financieros"
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-full sm:rounded-xl border border-line bg-surface-soft text-muted hover:text-ink hover:border-line-strong transition cursor-pointer"
      >
        <Bell size={16} className={unreadCount > 0 ? "text-primary-bright" : ""} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-on-primary text-[10px] font-bold flex items-center justify-center tabular-nums">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && isMobile && (
        <FinanceModalFrame
          title="Avisos financieros"
          subtitle={
            unreadCount > 0
              ? `${unreadCount} sin leer`
              : "Cortes, pagos y resumen semanal"
          }
          onClose={() => setOpen(false)}
          stickyLayout
          maxWidthClass="max-w-md"
          footer={
            unreadCount > 0 ? (
              <button
                type="button"
                onClick={markAllRead}
                className="btn-secondary w-full min-h-11 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCheck size={14} aria-hidden="true" />
                <span>Marcar todas como leídas</span>
              </button>
            ) : undefined
          }
        >
          <div className="-mx-5 -my-4">{listBody}</div>
        </FinanceModalFrame>
      )}

      {open && !isMobile && (
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label="Avisos de pagos y tarjetas"
          onKeyDown={(e) => {
            if (e.key !== "Tab" || !panelRef.current) return;
            const focusables = Array.from(
              panelRef.current.querySelectorAll<HTMLElement>(
                'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
              )
            );
            if (focusables.length === 0) return;
            const first = focusables[0]!;
            const last = focusables[focusables.length - 1]!;
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first.focus();
            }
          }}
          className="absolute right-0 mt-2 w-[340px] max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-surface-raised shadow-2xl z-50 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-line flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-ink">Avisos financieros</p>
              <p className="text-[11px] text-subtle">
                {unreadCount > 0 ? `${unreadCount} sin leer` : "Cortes, pagos y resumen semanal"}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-primary-bright hover:bg-primary/10 transition cursor-pointer"
                >
                  <CheckCheck size={14} aria-hidden="true" />
                  Leídas
                </button>
              )}
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => closeDesktopPopover(true)}
                aria-label="Cerrar avisos"
                className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:text-ink transition cursor-pointer"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="max-h-[min(65dvh,calc(100dvh-10rem))] overflow-y-auto">
            {listBody}
          </div>
        </div>
      )}
    </div>
  );
}
