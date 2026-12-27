"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarPlus,
  Check,
  CreditCard,
  Gift,
  MessageCircle,
  MoreHorizontal,
  PauseCircle,
  Pencil,
  PlayCircle,
  Search,
  Trash2,
} from "lucide-react";
import { formatMoney } from "@/features/finance/types";
import { formatShortDateEs } from "../navigation";
import { buildWhatsAppRenewalUrl } from "../utils/saas-admin-metrics";
import {
  SAAS_CANCEL_REASON_LABELS,
  type SaasCancelReasonCode,
  type SaasSubscriberAdminView,
} from "../types";

export type SubscriberFilter =
  | "all"
  | "active"
  | "expiring"
  | "cancelling"
  | "trial"
  | "expired"
  | "suspended"
  | "card"
  | "courtesy";

type SubscriberSort = "urgency" | "newest" | "expiry" | "usage";

interface SaasSubscribersTabProps {
  subscribers: SaasSubscriberAdminView[];
  subSearch: string;
  onSubSearchChange: (val: string) => void;
  subFilter: SubscriberFilter;
  onSubFilterChange: (val: SubscriberFilter) => void;
  busyId: string | null;
  onOpenEdit: (userId: string) => void;
  onOpenGrantPayment: (sub: SaasSubscriberAdminView) => void;
  onOpenDelete: (sub: SaasSubscriberAdminView) => void;
  onQuickAction: (
    sub: SaasSubscriberAdminView,
    action: "extend_trial" | "grant_courtesy" | "suspend" | "reactivate",
    opts?: { days?: number }
  ) => Promise<void> | void;
  onGoToProofs: () => void;
  onGoToCancellations: () => void;
}

function getInitials(name: string, email: string): string {
  const src = (name || email || "?").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

export function SaasSubscribersTab({
  subscribers,
  subSearch,
  onSubSearchChange,
  subFilter,
  onSubFilterChange,
  busyId,
  onOpenEdit,
  onOpenGrantPayment,
  onOpenDelete,
  onQuickAction,
  onGoToProofs,
  onGoToCancellations,
}: SaasSubscribersTabProps) {
  const [sortBy, setSortBy] = useState<SubscriberSort>("urgency");
  const [openMenuUserId, setOpenMenuUserId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenuUserId) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenuUserId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuUserId(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuUserId]);

  const filterCounts = useMemo(() => {
    const counts: Record<SubscriberFilter, number> = {
      all: subscribers.length,
      active: 0,
      expiring: 0,
      cancelling: 0,
      trial: 0,
      expired: 0,
      suspended: 0,
      card: 0,
      courtesy: 0,
    };
    for (const s of subscribers) {
      if (s.is_suspended) {
        counts.suspended += 1;
        continue;
      }
      if (s.effective_tier === "paid") counts.active += 1;
      if (s.expiring_soon) counts.expiring += 1;
      if (!s.auto_renew && Boolean(s.cancel_at_period_end) && s.effective_tier === "paid") {
        counts.cancelling += 1;
      }
      if (s.effective_tier === "trial" || s.effective_tier === "provisional") {
        counts.trial += 1;
      }
      if (s.effective_tier === "expired") counts.expired += 1;
      if (s.auto_renew) counts.card += 1;
      if (Number(s.price_gtq) === 0 || s.last_payment_method === "courtesy") {
        counts.courtesy += 1;
      }
    }
    return counts;
  }, [subscribers]);

  const visibleFilters = useMemo(() => {
    const core: Array<{ id: SubscriberFilter; label: string }> = [
      { id: "all", label: "Todos" },
      { id: "active", label: "Activos" },
      { id: "trial", label: "Prueba" },
      { id: "expiring", label: "Por vencer" },
      { id: "expired", label: "Vencidos" },
      { id: "suspended", label: "Suspendidos" },
    ];
    const contextual: Array<{ id: SubscriberFilter; label: string }> = [
      { id: "card", label: "Tarjeta auto" },
      { id: "cancelling", label: "Canceló auto" },
      { id: "courtesy", label: "Cortesía" },
    ];
    return [
      ...core,
      ...contextual.filter((f) => filterCounts[f.id] > 0 || subFilter === f.id),
    ];
  }, [filterCounts, subFilter]);

  const filteredSubscribers = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    const list = subscribers.filter((s) => {
      if (subFilter === "suspended" && !s.is_suspended) return false;
      if (subFilter === "active" && (s.is_suspended || s.effective_tier !== "paid")) {
        return false;
      }
      if (subFilter === "expiring" && (s.is_suspended || !s.expiring_soon)) {
        return false;
      }
      if (
        subFilter === "cancelling" &&
        (s.is_suspended ||
          !(!s.auto_renew && Boolean(s.cancel_at_period_end) && s.effective_tier === "paid"))
      ) {
        return false;
      }
      if (
        subFilter === "trial" &&
        (s.is_suspended ||
          (s.effective_tier !== "trial" && s.effective_tier !== "provisional"))
      ) {
        return false;
      }
      if (subFilter === "expired" && (s.is_suspended || s.effective_tier !== "expired")) {
        return false;
      }
      if (subFilter === "card" && (s.is_suspended || !s.auto_renew)) return false;
      if (
        subFilter === "courtesy" &&
        (s.is_suspended ||
          !(Number(s.price_gtq) === 0 || s.last_payment_method === "courtesy"))
      ) {
        return false;
      }
      if (!q) return true;
      return (
        s.customer_name.toLowerCase().includes(q) ||
        s.customer_email.toLowerCase().includes(q) ||
        (s.admin_notes ?? "").toLowerCase().includes(q)
      );
    });

    if (sortBy === "urgency") return list;

    return [...list].sort((a, b) => {
      if (sortBy === "newest") {
        return Date.parse(b.created_at) - Date.parse(a.created_at);
      }
      if (sortBy === "expiry") {
        const aEnd = a.access_until ? Date.parse(a.access_until) : Number.MAX_SAFE_INTEGER;
        const bEnd = b.access_until ? Date.parse(b.access_until) : Number.MAX_SAFE_INTEGER;
        return aEnd - bEnd;
      }
      // usage
      const aUsage =
        a.monthly_usage.chatUsed + a.monthly_usage.ocrUsed * 3 + a.monthly_usage.coachUsed * 2;
      const bUsage =
        b.monthly_usage.chatUsed + b.monthly_usage.ocrUsed * 3 + b.monthly_usage.coachUsed * 2;
      return bUsage - aUsage;
    });
  }, [subscribers, subFilter, subSearch, sortBy]);

  return (
    <div className="space-y-3.5">
      {/* Row 1: Full-width Search + Sort */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            size={14}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
          />
          <input
            type="search"
            value={subSearch}
            onChange={(e) => onSubSearchChange(e.target.value)}
            placeholder="Buscar por nombre, correo o nota interna…"
            className="input-field min-h-10 w-full !pl-9 !py-1.5 text-xs"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-muted shrink-0">
          <span className="hidden sm:inline text-[11px] text-subtle">Ordenar:</span>
          <select
            aria-label="Ordenar clientes"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SubscriberSort)}
            className="input-field !w-auto min-h-10 !py-1.5 text-xs"
          >
            <option value="urgency">Prioridad operativa</option>
            <option value="newest">Más recientes</option>
            <option value="expiry">Próximo vencimiento</option>
            <option value="usage">Mayor uso de IA</option>
          </select>
        </label>
      </div>

      {/* Row 2: Filter Pills with Live Counts */}
      <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
        {visibleFilters.map((f) => {
          const count = filterCounts[f.id];
          const active = subFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => onSubFilterChange(f.id)}
              className={`min-h-8 rounded-full border px-3 text-[11px] font-medium transition inline-flex items-center gap-1.5 cursor-pointer ${
                active
                  ? "border-primary bg-primary/14 text-primary-bright font-semibold"
                  : "border-line bg-surface-soft text-muted hover:text-ink hover:border-line-strong"
              }`}
            >
              <span>{f.label}</span>
              <span
                className={`text-[10px] ${
                  active ? "text-primary-bright" : "text-subtle"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Subscriber List */}
      {filteredSubscribers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface-soft/35 px-4 py-8 text-center space-y-2">
          <p className="text-sm font-semibold text-ink">
            No hay clientes con este filtro
          </p>
          <p className="text-xs text-muted">
            Prueba limpiando la búsqueda o cambiando el estado seleccionado.
          </p>
          {(subSearch.trim() !== "" || subFilter !== "all") && (
            <button
              type="button"
              onClick={() => {
                onSubSearchChange("");
                onSubFilterChange("all");
              }}
              className="btn-secondary min-h-9 px-3.5 text-xs cursor-pointer"
            >
              Ver todos los clientes ({subscribers.length})
            </button>
          )}
        </div>
      ) : (
        <ul className="space-y-2">
          {filteredSubscribers.map((sub) => {
            const busy = busyId === `sub:${sub.user_id}`;
            const isSuspended = sub.is_suspended;
            const isCourtesy =
              Number(sub.price_gtq) === 0 || sub.last_payment_method === "courtesy";
            const menuOpen = openMenuUserId === sub.user_id;

            const tierBadge = isSuspended
              ? {
                  label: "Suspendido",
                  cls: "border-line bg-surface-raised text-muted",
                  avatarCls: "border-line bg-surface-raised text-muted",
                }
              : sub.effective_tier === "paid"
                ? {
                    label: `Activo · ${sub.days_remaining}d`,
                    cls: sub.expiring_soon
                      ? "border-warning-line bg-warning-soft text-warning"
                      : "border-success-line bg-success-soft text-success",
                    avatarCls: sub.expiring_soon
                      ? "border-warning-line bg-warning-soft text-warning"
                      : "border-success-line bg-success-soft text-success",
                  }
                : sub.effective_tier === "provisional"
                  ? {
                      label: `Pase 48h · ${sub.hours_remaining}h`,
                      cls: "border-warning-line bg-warning-soft text-warning",
                      avatarCls: "border-warning-line bg-warning-soft text-warning",
                    }
                  : sub.effective_tier === "trial"
                    ? {
                        label: `Prueba · ${sub.days_remaining}d`,
                        cls: sub.expiring_soon
                          ? "border-warning-line bg-warning-soft text-warning"
                          : "border-primary/35 bg-primary/12 text-primary-bright",
                        avatarCls: "border-primary/35 bg-primary/12 text-primary-bright",
                      }
                    : {
                        label: "Vencido",
                        cls: "border-danger-line bg-danger-soft text-danger-text",
                        avatarCls: "border-danger-line bg-danger-soft text-danger-text",
                      };

            const chatPct =
              sub.monthly_chat_limit > 0
                ? Math.min(
                    100,
                    Math.round((sub.monthly_usage.chatUsed / sub.monthly_chat_limit) * 100)
                  )
                : 0;

            const waUrl = buildWhatsAppRenewalUrl({
              customerName: sub.customer_name || sub.customer_email,
              priceGtq: sub.price_gtq,
              effectiveTier: sub.effective_tier,
              daysRemaining: sub.days_remaining,
              accessUntil: sub.access_until,
            });

            return (
              <li
                key={sub.user_id}
                className={`rounded-2xl border p-3.5 transition ${
                  isSuspended
                    ? "border-line/70 bg-surface-soft/25 opacity-80 hover:opacity-100"
                    : "border-line bg-surface-soft/45 hover:border-line-strong"
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  {/* Left: Identity + Status + Metadata */}
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      aria-hidden="true"
                      className={`h-9 w-9 shrink-0 rounded-full border flex items-center justify-center text-xs font-bold ${tierBadge.avatarCls}`}
                    >
                      {getInitials(sub.customer_name, sub.customer_email)}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenEdit(sub.user_id)}
                          className="text-sm font-semibold text-ink hover:text-primary-bright transition truncate text-left cursor-pointer"
                        >
                          {sub.customer_name || "Sin nombre"}
                        </button>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${tierBadge.cls}`}
                        >
                          {tierBadge.label}
                        </span>
                        {sub.auto_renew && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
                            <CreditCard size={10} aria-hidden="true" />
                            Tarjeta auto
                          </span>
                        )}
                        {!sub.auto_renew &&
                          sub.cancel_at_period_end &&
                          sub.effective_tier === "paid" && (
                            <button
                              type="button"
                              onClick={onGoToCancellations}
                              title={
                                sub.last_cancel_reason
                                  ? `Motivo: ${SAAS_CANCEL_REASON_LABELS[sub.last_cancel_reason as SaasCancelReasonCode] ?? sub.last_cancel_reason}`
                                  : "Canceló renovación automática"
                              }
                              className="rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning cursor-pointer"
                            >
                              Cancela{" "}
                              {sub.access_until
                                ? formatShortDateEs(sub.access_until)
                                : "al vencer"}
                            </button>
                          )}
                        {isCourtesy && !isSuspended && (
                          <span className="rounded-full border border-line bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-muted">
                            Cortesía
                          </span>
                        )}
                        {sub.pending_proofs_count > 0 && (
                          <button
                            type="button"
                            onClick={onGoToProofs}
                            className="rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-bold text-warning cursor-pointer"
                          >
                            {sub.pending_proofs_count} boleta pendiente
                          </button>
                        )}
                      </div>

                      <p className="text-xs text-muted truncate">
                        {sub.customer_email || "Sin correo"}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-subtle tabular-nums">
                        <span>{formatMoney(sub.price_gtq, "GTQ")}/mes</span>
                        {sub.access_until && !isSuspended && (
                          <span>Vence {formatShortDateEs(sub.access_until)}</span>
                        )}
                        {sub.approved_proofs_count > 0 && (
                          <span>
                            {sub.approved_proofs_count}{" "}
                            {sub.approved_proofs_count === 1 ? "pago" : "pagos"}
                          </span>
                        )}
                        {!isSuspended && (
                          <span className="inline-flex items-center gap-1.5">
                            <span>
                              IA: {sub.monthly_usage.chatUsed}/{sub.monthly_chat_limit} chat ·{" "}
                              {sub.monthly_usage.ocrUsed}/{sub.monthly_ocr_limit} OCR
                            </span>
                            <span
                              aria-hidden="true"
                              className="hidden sm:inline-block h-1.5 w-12 overflow-hidden rounded-full bg-surface-raised"
                            >
                              <span
                                className="block h-full rounded-full bg-primary"
                                style={{ width: `${Math.max(chatPct > 0 ? 8 : 0, chatPct)}%` }}
                              />
                            </span>
                          </span>
                        )}
                      </div>

                      {sub.admin_notes && (
                        <p className="text-[11px] text-muted italic">
                          Nota: {sub.admin_notes}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right: Contextual Actions (Max 2 visible + Overflow Menu) */}
                  <div
                    ref={menuOpen ? menuContainerRef : undefined}
                    className="relative flex flex-wrap items-center gap-1.5 shrink-0"
                  >
                    {isSuspended ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onQuickAction(sub, "reactivate")}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-success-line bg-success-soft px-3 text-xs font-semibold text-success hover:opacity-90 transition cursor-pointer disabled:opacity-50"
                        >
                          <PlayCircle size={13} aria-hidden="true" />
                          <span>Reactivar</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onOpenDelete(sub)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-danger-line bg-danger-soft px-3 text-xs font-semibold text-danger-text hover:opacity-90 transition cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          <span>Eliminar</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onOpenGrantPayment(sub)}
                          className="btn-primary min-h-9 !py-1 !px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Check size={13} aria-hidden="true" />
                          <span>Registrar pago</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenEdit(sub.user_id)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong transition cursor-pointer"
                        >
                          <Pencil size={12} aria-hidden="true" />
                          <span>Editar</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      aria-label={`Más acciones para ${sub.customer_name || sub.customer_email}`}
                      aria-expanded={menuOpen}
                      aria-haspopup="menu"
                      onClick={() =>
                        setOpenMenuUserId((cur) =>
                          cur === sub.user_id ? null : sub.user_id
                        )
                      }
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface-raised text-muted hover:text-ink hover:border-line-strong transition cursor-pointer"
                    >
                      <MoreHorizontal size={15} aria-hidden="true" />
                    </button>

                    {menuOpen && (
                      <div
                        role="menu"
                        className="absolute right-0 top-10 z-30 w-48 rounded-xl border border-line-strong bg-surface-raised p-1.5 shadow-xl space-y-0.5 text-xs"
                      >
                        {isSuspended ? (
                          <>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuUserId(null);
                                onOpenEdit(sub.user_id);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft cursor-pointer"
                            >
                              <Pencil size={13} className="text-muted" aria-hidden="true" />
                              <span>Ver / editar ficha</span>
                            </button>
                            <a
                              role="menuitem"
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => setOpenMenuUserId(null)}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft"
                            >
                              <MessageCircle
                                size={13}
                                className="text-muted"
                                aria-hidden="true"
                              />
                              <span>Escribir por WhatsApp</span>
                            </a>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              role="menuitem"
                              disabled={busy}
                              onClick={() => {
                                setOpenMenuUserId(null);
                                void onQuickAction(sub, "extend_trial", { days: 7 });
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft cursor-pointer disabled:opacity-50"
                            >
                              <CalendarPlus
                                size={13}
                                className="text-muted"
                                aria-hidden="true"
                              />
                              <span>Extender prueba +7d</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              disabled={busy}
                              onClick={() => {
                                setOpenMenuUserId(null);
                                void onQuickAction(sub, "grant_courtesy", { days: 30 });
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft cursor-pointer disabled:opacity-50"
                            >
                              <Gift size={13} className="text-muted" aria-hidden="true" />
                              <span>Cortesía +30d (Q0)</span>
                            </button>
                            <a
                              role="menuitem"
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => setOpenMenuUserId(null)}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft"
                            >
                              <MessageCircle
                                size={13}
                                className="text-muted"
                                aria-hidden="true"
                              />
                              <span>Recordar por WhatsApp</span>
                            </a>
                            <div className="my-1 border-t border-line" />
                            <button
                              type="button"
                              role="menuitem"
                              disabled={busy}
                              onClick={() => {
                                setOpenMenuUserId(null);
                                void onQuickAction(sub, "suspend");
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-danger-text hover:bg-danger-soft/50 cursor-pointer disabled:opacity-50"
                            >
                              <PauseCircle size={13} aria-hidden="true" />
                              <span>Pausar acceso IA</span>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
