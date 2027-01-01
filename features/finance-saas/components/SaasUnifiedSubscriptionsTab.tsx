"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  CalendarPlus,
  Check,
  CreditCard,
  ExternalLink,
  Gift,
  History,
  KeyRound,
  LayoutGrid,
  List,
  MessageCircle,
  MoreHorizontal,
  PauseCircle,
  Pencil,
  Percent,
  PlayCircle,
  Search,
  Trash2,
  XCircle,
} from "lucide-react";
import { formatMoney } from "@/features/finance/types";
import type { ClientMaintenanceContract } from "@/features/client-maintenance/types";
import {
  SAAS_CANCEL_REASON_LABELS,
  type SaasCancelReasonCode,
  type SaasSubscriberAdminView,
} from "../types";
import {
  formatCompactTokenCount,
  resolveSubscriberMonthlyBudgetGtq,
} from "../utils/ai-quota-alerts";
import { buildWhatsAppRenewalUrl } from "../utils/saas-admin-metrics";
import {
  formatGuatemalaShortDateEs,
  type SaasSystemScope,
  type UnifiedSubscriptionItem,
} from "../utils/saas-hub-metrics";
import { computeCycleTimelineProgress } from "../utils/saas-subscriber-charts";
import { SaasSubscribersChartsPanel } from "./SaasSubscribersChartsPanel";

export type UnifiedSubscriptionFilter =
  | "all"
  | "active"
  | "trial"
  | "expiring"
  | "attention"
  | "card"
  | "cancelling"
  | "courtesy"
  | "paused";

type SubscriptionSort = "urgency" | "newest" | "expiry" | "amount";
type ViewMode = "cards" | "list";

interface SaasUnifiedSubscriptionsTabProps {
  items: UnifiedSubscriptionItem[];
  selectedScope: SaasSystemScope;
  search: string;
  onSearchChange: (val: string) => void;
  filter: UnifiedSubscriptionFilter;
  onFilterChange: (val: UnifiedSubscriptionFilter) => void;
  busyId: string | null;
  // Colibrí actions
  onOpenEditSubscriber: (userId: string) => void;
  onOpenGrantPayment: (sub: SaasSubscriberAdminView) => void;
  onOpenDeleteSubscriber: (sub: SaasSubscriberAdminView) => void;
  onQuickSubscriberAction: (
    sub: SaasSubscriberAdminView,
    action: "extend_trial" | "grant_courtesy" | "suspend" | "reactivate",
    opts?: { days?: number }
  ) => Promise<void> | void;
  // Connected App / Contract actions
  onOpenContractHistory: (contract: ClientMaintenanceContract) => void;
  onOpenEditContract: (contract: ClientMaintenanceContract) => void;
  onRequestCancelContract: (contract: ClientMaintenanceContract) => void;
  onRequestDeleteContract: (contract: ClientMaintenanceContract) => void;
  onRequestRotateContractToken: (contract: ClientMaintenanceContract) => void;
  onRecordMaintenanceFees: (
    contractId: string,
    eventId: string
  ) => Promise<void> | void;
  // Cross-tab navigation
  onGoToPayments: () => void;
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

function badgeStylesForItem(item: UnifiedSubscriptionItem): {
  cls: string;
  avatarCls: string;
} {
  if (item.isPaused) {
    return {
      cls: "border-line bg-surface-raised text-muted",
      avatarCls: "border-line bg-surface-raised text-muted",
    };
  }
  if (item.status === "past_due" || item.status === "expired") {
    return {
      cls: "border-danger-line bg-danger-soft text-danger-text",
      avatarCls: "border-danger-line bg-danger-soft text-danger-text",
    };
  }
  if (
    item.status === "expired_trial" ||
    item.status === "pending_activation" ||
    item.status === "provisional" ||
    item.isExpiringSoon
  ) {
    return {
      cls: "border-warning-line bg-warning-soft text-warning",
      avatarCls: "border-warning-line bg-warning-soft text-warning",
    };
  }
  if (item.status === "active") {
    return {
      cls: "border-success-line bg-success-soft text-success",
      avatarCls: "border-success-line bg-success-soft text-success",
    };
  }
  return {
    cls: "border-primary/35 bg-primary/12 text-primary-bright",
    avatarCls: "border-primary/35 bg-primary/12 text-primary-bright",
  };
}

function timelineBarFill(
  tone: "success" | "primary" | "warning" | "danger" | "muted"
): string {
  if (tone === "danger") return "var(--chart-loss)";
  if (tone === "warning") return "var(--chart-cat-2)";
  if (tone === "success") return "var(--chart-gain)";
  if (tone === "primary") return "var(--chart-cat-1)";
  return "var(--text-subtle)";
}

export function SaasUnifiedSubscriptionsTab({
  items,
  selectedScope,
  search,
  onSearchChange,
  filter,
  onFilterChange,
  busyId,
  onOpenEditSubscriber,
  onOpenGrantPayment,
  onOpenDeleteSubscriber,
  onQuickSubscriberAction,
  onOpenContractHistory,
  onOpenEditContract,
  onRequestCancelContract,
  onRequestDeleteContract,
  onRequestRotateContractToken,
  onRecordMaintenanceFees,
  onGoToPayments,
  onGoToCancellations,
}: SaasUnifiedSubscriptionsTabProps) {
  const [sortBy, setSortBy] = useState<SubscriptionSort>("urgency");
  const [viewMode, setViewMode] = useState<ViewMode>("cards");
  const [showCharts, setShowCharts] = useState(true);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenuId) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenuId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuId(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuId]);

  const counts = useMemo(() => {
    const map: Record<UnifiedSubscriptionFilter, number> = {
      all: items.length,
      active: 0,
      trial: 0,
      expiring: 0,
      attention: 0,
      card: 0,
      cancelling: 0,
      courtesy: 0,
      paused: 0,
    };
    for (const item of items) {
      if (item.isPaused) {
        map.paused += 1;
        continue;
      }
      if (item.status === "active") map.active += 1;
      if (item.status === "trialing" || item.status === "provisional") {
        map.trial += 1;
      }
      if (item.isExpiringSoon) map.expiring += 1;
      if (item.needsAttention) map.attention += 1;
      if (item.autoRenew) map.card += 1;
      if (!item.autoRenew && item.cancelAtPeriodEnd && item.status === "active") {
        map.cancelling += 1;
      }
      if (item.isCourtesy) map.courtesy += 1;
    }
    return map;
  }, [items]);

  const visibleFilters = useMemo(() => {
    const core: Array<{ id: UnifiedSubscriptionFilter; label: string }> = [
      { id: "all", label: "Todos" },
      { id: "active", label: "Activos" },
      { id: "trial", label: "Prueba" },
      { id: "attention", label: "Vencidos / Atención" },
      { id: "expiring", label: "Por vencer" },
      { id: "paused", label: "Pausados" },
    ];
    const contextual: Array<{ id: UnifiedSubscriptionFilter; label: string }> = [
      { id: "card", label: "Tarjeta auto" },
      { id: "cancelling", label: "Canceló auto" },
      { id: "courtesy", label: "Cortesía" },
    ];
    return [
      ...core,
      ...contextual.filter((f) => counts[f.id] > 0 || filter === f.id),
    ];
  }, [counts, filter]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (filter === "paused" && !item.isPaused) return false;
      if (filter === "active" && (item.isPaused || item.status !== "active")) {
        return false;
      }
      if (
        filter === "trial" &&
        (item.isPaused ||
          (item.status !== "trialing" && item.status !== "provisional"))
      ) {
        return false;
      }
      if (filter === "expiring" && (item.isPaused || !item.isExpiringSoon)) {
        return false;
      }
      if (filter === "attention" && (item.isPaused || !item.needsAttention)) {
        return false;
      }
      if (filter === "card" && (item.isPaused || !item.autoRenew)) return false;
      if (
        filter === "cancelling" &&
        (item.isPaused ||
          !(!item.autoRenew && item.cancelAtPeriodEnd && item.status === "active"))
      ) {
        return false;
      }
      if (filter === "courtesy" && (item.isPaused || !item.isCourtesy)) {
        return false;
      }
      if (!q) return true;
      return (
        item.clientName.toLowerCase().includes(q) ||
        item.clientEmail.toLowerCase().includes(q) ||
        item.systemLabel.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q)
      );
    });

    if (sortBy === "urgency") return list;

    return [...list].sort((a, b) => {
      if (sortBy === "newest") {
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
      if (sortBy === "expiry") {
        const aEnd = a.nextDateIsoOrYmd
          ? Date.parse(a.nextDateIsoOrYmd)
          : Number.MAX_SAFE_INTEGER;
        const bEnd = b.nextDateIsoOrYmd
          ? Date.parse(b.nextDateIsoOrYmd)
          : Number.MAX_SAFE_INTEGER;
        return aEnd - bEnd;
      }
      return b.amountGtqNormalized30d - a.amountGtqNormalized30d || b.amount - a.amount;
    });
  }, [items, filter, search, sortBy]);

  const contractById = useMemo(() => {
    const map = new Map<string, ClientMaintenanceContract>();
    for (const item of items) {
      if (item.maintenanceContract) {
        map.set(item.maintenanceContract.id, item.maintenanceContract);
      }
    }
    return map;
  }, [items]);

  const renderOverflowMenu = (
    item: UnifiedSubscriptionItem,
    colibriSub: SaasSubscriberAdminView | undefined,
    contract: ClientMaintenanceContract | undefined,
    waUrl: string | null,
    canDeleteContract: boolean,
    isBusy: boolean
  ) => (
    <div
      role="menu"
      className="absolute right-0 top-10 z-30 w-52 rounded-xl border border-line-strong bg-surface-raised p-1.5 shadow-xl space-y-0.5 text-xs"
    >
      {colibriSub ? (
        colibriSub.is_suspended ? (
          <>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                onOpenEditSubscriber(colibriSub.user_id);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft cursor-pointer"
            >
              <Pencil size={13} className="text-muted" aria-hidden="true" />
              <span>Ver / editar ficha</span>
            </button>
            {waUrl && (
              <a
                role="menuitem"
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpenMenuId(null)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft"
              >
                <MessageCircle
                  size={13}
                  className="text-muted"
                  aria-hidden="true"
                />
                <span>Escribir por WhatsApp</span>
              </a>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              role="menuitem"
              disabled={isBusy}
              onClick={() => {
                setOpenMenuId(null);
                void onQuickSubscriberAction(colibriSub, "extend_trial", {
                  days: 7,
                });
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
              disabled={isBusy}
              onClick={() => {
                setOpenMenuId(null);
                void onQuickSubscriberAction(colibriSub, "grant_courtesy", {
                  days: 30,
                });
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft cursor-pointer disabled:opacity-50"
            >
              <Gift size={13} className="text-muted" aria-hidden="true" />
              <span>Cortesía +30d (Q0)</span>
            </button>
            {waUrl && (
              <a
                role="menuitem"
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpenMenuId(null)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft"
              >
                <MessageCircle
                  size={13}
                  className="text-muted"
                  aria-hidden="true"
                />
                <span>Recordar por WhatsApp</span>
              </a>
            )}
            <div className="my-1 border-t border-line" />
            <button
              type="button"
              role="menuitem"
              disabled={isBusy}
              onClick={() => {
                setOpenMenuId(null);
                void onQuickSubscriberAction(colibriSub, "suspend");
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-danger-text hover:bg-danger-soft/50 cursor-pointer disabled:opacity-50"
            >
              <PauseCircle size={13} aria-hidden="true" />
              <span>Pausar acceso IA</span>
            </button>
          </>
        )
      ) : contract ? (
        <>
          {item.lastPaymentInvoiceUrl && (
            <a
              role="menuitem"
              href={item.lastPaymentInvoiceUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpenMenuId(null)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft"
            >
              <ExternalLink
                size={13}
                className="text-success"
                aria-hidden="true"
              />
              <span>Abrir factura FEL</span>
            </a>
          )}
          {!contract.app_id && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                onRequestRotateContractToken(contract);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft cursor-pointer"
            >
              <KeyRound size={13} className="text-muted" aria-hidden="true" />
              <span>Rotar token contrato</span>
            </button>
          )}
          {contract.status !== "cancelled" && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                onRequestCancelContract(contract);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-danger-text hover:bg-danger-soft/50 cursor-pointer"
            >
              <XCircle size={13} aria-hidden="true" />
              <span>Cancelar suscripción</span>
            </button>
          )}
          {canDeleteContract && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                onRequestDeleteContract(contract);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-danger-text hover:bg-danger-soft/50 cursor-pointer"
            >
              <Trash2 size={13} aria-hidden="true" />
              <span>Eliminar contrato</span>
            </button>
          )}
        </>
      ) : null}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Interactive Visual Analytics Strip (Donut + AI Usage vs 80% Bar Chart) */}
      {showCharts && items.length > 0 && (
        <SaasSubscribersChartsPanel
          items={items}
          activeFilter={filter}
          onSelectFilter={onFilterChange}
          onOpenSubscriber={onOpenEditSubscriber}
          onOpenContract={(contractId) => {
            const c = contractById.get(contractId);
            if (c) onOpenEditContract(c);
          }}
        />
      )}

      {/* Row 1: Search + Sort + View Mode + Charts Toggle */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            size={14}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar por cliente, correo, sistema SaaS o nota interna…"
            className="input-field min-h-10 w-full !pl-9 !py-1.5 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="flex items-center gap-2 text-xs text-muted">
            <span className="hidden md:inline text-[11px] text-subtle">
              Ordenar:
            </span>
            <select
              aria-label="Ordenar suscripciones"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SubscriptionSort)}
              className="input-field !w-auto min-h-10 !py-1.5 text-xs"
            >
              <option value="urgency">Prioridad operativa</option>
              <option value="newest">Más recientes</option>
              <option value="expiry">Próximo vencimiento</option>
              <option value="amount">Mayor tarifa</option>
            </select>
          </label>

          {/* Cards vs Compact List toggle */}
          <div
            role="group"
            aria-label="Modo de vista de suscriptores"
            className="inline-flex min-h-10 items-center rounded-xl border border-line bg-surface-soft p-0.5 text-[11px]"
          >
            <button
              type="button"
              aria-pressed={viewMode === "cards"}
              onClick={() => setViewMode("cards")}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 font-medium transition cursor-pointer ${
                viewMode === "cards"
                  ? "bg-surface-raised text-ink font-semibold"
                  : "text-muted hover:text-ink"
              }`}
            >
              <LayoutGrid size={12} aria-hidden="true" />
              <span>Tarjetas</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "list"}
              onClick={() => setViewMode("list")}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 font-medium transition cursor-pointer ${
                viewMode === "list"
                  ? "bg-surface-raised text-ink font-semibold"
                  : "text-muted hover:text-ink"
              }`}
            >
              <List size={12} aria-hidden="true" />
              <span>Lista</span>
            </button>
          </div>

          <button
            type="button"
            aria-pressed={showCharts}
            onClick={() => setShowCharts((v) => !v)}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-medium transition cursor-pointer ${
              showCharts
                ? "border-primary/40 bg-primary/10 text-primary-bright"
                : "border-line bg-surface-soft text-muted hover:text-ink"
            }`}
          >
            <BarChart3 size={12} aria-hidden="true" />
            <span className="hidden sm:inline">Gráficos</span>
          </button>
        </div>
      </div>

      {/* Row 2: Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
        {visibleFilters.map((f) => {
          const count = counts[f.id];
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => onFilterChange(f.id)}
              className={`min-h-8 rounded-full border px-3 text-[11px] font-medium transition inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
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

      {/* Empty State */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface-soft/35 px-4 py-8 text-center space-y-2">
          <p className="text-sm font-semibold text-ink">
            No hay suscripciones con este filtro
          </p>
          <p className="text-xs text-muted">
            Prueba limpiando la búsqueda o cambiando el estado seleccionado.
          </p>
          {(search.trim() !== "" || filter !== "all") && (
            <button
              type="button"
              onClick={() => {
                onSearchChange("");
                onFilterChange("all");
              }}
              className="btn-secondary min-h-9 px-3.5 text-xs cursor-pointer"
            >
              Ver todas las suscripciones ({items.length})
            </button>
          )}
        </div>
      ) : viewMode === "cards" ? (
        /* Visual 2-Column Operate Cards Grid */
        <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2 tabular-nums">
          {filteredItems.map((item) => {
            const styles = badgeStylesForItem(item);
            const menuOpen = openMenuId === item.id;
            const colibriSub = item.colibriSubscriber;
            const contract = item.maintenanceContract;
            const timeline = computeCycleTimelineProgress(item);

            const isBusy = colibriSub
              ? busyId === `sub:${colibriSub.user_id}`
              : contract
                ? busyId === `rotate:${contract.id}` ||
                  busyId === `cancel:${contract.id}` ||
                  busyId === `delete:${contract.id}`
                : false;

            const aiBudgetGtq = colibriSub
              ? (colibriSub.monthly_usage.budgetGtq ??
                resolveSubscriberMonthlyBudgetGtq(
                  colibriSub.effective_tier,
                  colibriSub.monthly_ai_budget_gtq
                ))
              : 0;
            const aiCostGtq = colibriSub
              ? (colibriSub.monthly_usage.estimatedCostGtq ?? 0)
              : 0;
            const aiTokens = colibriSub
              ? (colibriSub.monthly_usage.totalTokens ?? 0)
              : 0;
            const aiPct = colibriSub
              ? typeof colibriSub.monthly_usage.usagePct === "number"
                ? colibriSub.monthly_usage.usagePct
                : 0
              : 0;
            const aiHigh = aiPct >= 80;
            const aiExhausted = aiPct >= 100;

            const waUrl = colibriSub
              ? buildWhatsAppRenewalUrl({
                  customerName:
                    colibriSub.customer_name || colibriSub.customer_email,
                  priceGtq: colibriSub.price_gtq,
                  effectiveTier: colibriSub.effective_tier,
                  daysRemaining: colibriSub.days_remaining,
                  accessUntil: colibriSub.access_until,
                })
              : null;

            const canDeleteContract = Boolean(
              contract &&
                (contract.status === "cancelled" ||
                  (contract.status === "pending_activation" &&
                    !contract.last_payment_at) ||
                  (item.status === "expired_trial" && !contract.last_payment_at))
            );

            return (
              <li
                key={item.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3.5 transition ${
                  item.isPaused
                    ? "border-line/70 bg-surface-soft/25 opacity-80 hover:opacity-100"
                    : "border-line bg-surface-raised hover:border-line-strong"
                }`}
              >
                {/* Band 1: Identity & Badges */}
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div
                        aria-hidden="true"
                        className={`h-10 w-10 shrink-0 rounded-full border flex items-center justify-center text-xs font-bold ${styles.avatarCls}`}
                      >
                        {getInitials(item.clientName, item.clientEmail)}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (colibriSub) {
                                onOpenEditSubscriber(colibriSub.user_id);
                              } else if (contract) {
                                onOpenEditContract(contract);
                              }
                            }}
                            className="text-sm font-semibold text-ink hover:text-primary-bright transition truncate text-left cursor-pointer"
                          >
                            {item.clientName}
                          </button>

                          {selectedScope === "all" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-medium text-muted">
                              {item.source === "maintenance" && (
                                <Boxes size={10} aria-hidden="true" />
                              )}
                              <span>{item.systemLabel}</span>
                            </span>
                          )}
                        </div>

                        {item.subtitle && (
                          <p className="text-[11px] text-muted truncate">
                            {item.subtitle}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Price + Overflow Menu */}
                    <div
                      ref={menuOpen ? menuContainerRef : undefined}
                      className="relative flex items-start gap-1.5 shrink-0"
                    >
                      <div className="text-right pr-1">
                        <span className="block text-sm font-bold text-ink leading-tight">
                          {formatMoney(item.amount, item.currency)}
                        </span>
                        <span className="block text-[10px] text-subtle">
                          {item.billingIntervalDays === 30
                            ? "por mes"
                            : `cada ${item.billingIntervalDays}d`}
                        </span>
                      </div>

                      <button
                        type="button"
                        aria-label={`Más acciones para ${item.clientName}`}
                        aria-expanded={menuOpen}
                        aria-haspopup="menu"
                        onClick={() =>
                          setOpenMenuId((cur) =>
                            cur === item.id ? null : item.id
                          )
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-line bg-surface-soft text-muted hover:text-ink hover:border-line-strong transition cursor-pointer"
                      >
                        <MoreHorizontal size={14} aria-hidden="true" />
                      </button>

                      {menuOpen &&
                        renderOverflowMenu(
                          item,
                          colibriSub,
                          contract,
                          waUrl,
                          canDeleteContract,
                          isBusy
                        )}
                    </div>
                  </div>

                  {/* Contextual Status Pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${styles.cls}`}
                    >
                      {item.statusLabel}
                    </span>

                    {item.autoRenew && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
                        <CreditCard size={10} aria-hidden="true" />
                        Tarjeta auto
                      </span>
                    )}

                    {colibriSub &&
                      !colibriSub.auto_renew &&
                      colibriSub.cancel_at_period_end &&
                      colibriSub.effective_tier === "paid" && (
                        <button
                          type="button"
                          onClick={onGoToCancellations}
                          title={
                            colibriSub.last_cancel_reason
                              ? `Motivo: ${SAAS_CANCEL_REASON_LABELS[colibriSub.last_cancel_reason as SaasCancelReasonCode] ?? colibriSub.last_cancel_reason}`
                              : "Canceló renovación automática"
                          }
                          className="rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning cursor-pointer"
                        >
                          Cancela{" "}
                          {colibriSub.access_until
                            ? formatGuatemalaShortDateEs(colibriSub.access_until)
                            : "al vencer"}
                        </button>
                      )}

                    {item.isCourtesy && !item.isPaused && (
                      <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-medium text-muted">
                        Cortesía
                      </span>
                    )}

                    {colibriSub && !colibriSub.is_suspended && aiHigh && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          aiExhausted
                            ? "border-danger-line bg-danger-soft text-danger-text"
                            : "border-warning-line bg-warning-soft text-warning"
                        }`}
                      >
                        {aiExhausted ? "Tope IA 100%" : `IA ${aiPct}%`}
                      </span>
                    )}

                    {item.pendingProofsCount > 0 && (
                      <button
                        type="button"
                        onClick={onGoToPayments}
                        className="rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-bold text-warning cursor-pointer"
                      >
                        {item.pendingProofsCount} boleta pendiente
                      </button>
                    )}

                    {contract && contract.consecutive_failures > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-danger-line bg-danger-soft px-2 py-0.5 text-[10px] font-semibold text-danger-text">
                        <AlertTriangle size={10} aria-hidden="true" />
                        {contract.consecutive_failures}{" "}
                        {contract.consecutive_failures === 1
                          ? "fallo"
                          : "fallos"}
                      </span>
                    )}
                  </div>

                  {/* Band 2: Visual Telemetry Bars (Cycle Timeline + AI Budget Gauge) */}
                  <div className="space-y-2.5 pt-0.5">
                    {timeline.showBar && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-muted">
                            {timeline.leftLabel}
                          </span>
                          <span className="font-medium text-ink">
                            {item.nextDateIsoOrYmd
                              ? `${item.nextDateLabel} ${formatGuatemalaShortDateEs(item.nextDateIsoOrYmd)}`
                              : timeline.rightLabel}
                          </span>
                        </div>
                        <div
                          aria-hidden="true"
                          className="h-1.5 w-full overflow-hidden rounded-full bg-surface-soft"
                        >
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${timeline.elapsedPct}%`,
                              background: timelineBarFill(timeline.tone),
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {colibriSub && !colibriSub.is_suspended && (
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span
                            className={
                              aiExhausted
                                ? "font-semibold text-danger-text"
                                : aiHigh
                                  ? "font-semibold text-warning"
                                  : "text-muted"
                            }
                          >
                            IA del ciclo:{" "}
                            <strong className="text-ink">{aiPct}%</strong>
                            {aiBudgetGtq > 0 && (
                              <span className="text-subtle">
                                {" "}
                                ({formatMoney(aiCostGtq, "GTQ")} /{" "}
                                {formatMoney(aiBudgetGtq, "GTQ")})
                              </span>
                            )}
                          </span>
                          <span className="text-[10px] text-subtle">
                            {colibriSub.monthly_usage.chatUsed} chat ·{" "}
                            {colibriSub.monthly_usage.ocrUsed} OCR ·{" "}
                            {colibriSub.monthly_usage.coachUsed} coach
                            {aiTokens > 0
                              ? ` · ${formatCompactTokenCount(aiTokens)} tok`
                              : ""}
                          </span>
                        </div>
                        <div
                          aria-hidden="true"
                          className="relative h-1.5 w-full rounded-full bg-surface-soft"
                        >
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${aiPct > 0 ? Math.max(4, aiPct) : aiCostGtq > 0 ? 3 : 0}%`,
                              background: aiExhausted
                                ? "var(--chart-loss)"
                                : aiHigh
                                  ? "var(--chart-cat-2)"
                                  : colibriSub.effective_tier === "paid"
                                    ? "var(--chart-gain)"
                                    : "var(--chart-cat-1)",
                            }}
                          />
                          <span
                            className="pointer-events-none absolute top-[-1px] bottom-[-1px] w-px border-l border-dashed border-warning"
                            style={{ left: "80%" }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Payment / FEL / Notes Inline Row */}
                    {(item.lastPaymentAt ||
                      item.lastPaymentInvoiceUrl ||
                      item.notes ||
                      (contract &&
                        item.lastPaymentEventId &&
                        item.lastPaymentTotalFees &&
                        item.lastPaymentTotalFees > 0 &&
                        !item.lastPaymentFeeRecorded)) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-subtle">
                        {item.lastPaymentAt && (
                          <span>
                            Último pago{" "}
                            {formatGuatemalaShortDateEs(item.lastPaymentAt)}
                            {item.lastPaymentNet !== null
                              ? ` (Neto ${formatMoney(item.lastPaymentNet, item.currency)})`
                              : item.lastPaymentAmount
                                ? ` (${formatMoney(item.lastPaymentAmount, item.currency)})`
                                : ""}
                          </span>
                        )}

                        {item.lastPaymentInvoiceUrl && (
                          <a
                            href={item.lastPaymentInvoiceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-success hover:underline"
                          >
                            <ExternalLink size={10} aria-hidden="true" />
                            <span>FEL PDF</span>
                          </a>
                        )}

                        {contract &&
                          item.lastPaymentEventId &&
                          item.lastPaymentTotalFees &&
                          item.lastPaymentTotalFees > 0 &&
                          !item.lastPaymentFeeRecorded && (
                            <button
                              type="button"
                              disabled={
                                busyId === `fees:${item.lastPaymentEventId}`
                              }
                              onClick={() =>
                                void onRecordMaintenanceFees(
                                  contract.id,
                                  item.lastPaymentEventId!
                                )
                              }
                              className="inline-flex items-center gap-1 font-semibold text-warning hover:underline cursor-pointer disabled:opacity-50"
                            >
                              <Percent size={10} aria-hidden="true" />
                              <span>
                                Descontar{" "}
                                {formatMoney(
                                  item.lastPaymentTotalFees,
                                  item.currency
                                )}
                              </span>
                            </button>
                          )}

                        {item.notes && (
                          <span className="italic text-muted truncate max-w-full">
                            Nota: {item.notes}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Band 3: Clean Hairline Action Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {colibriSub ? (
                      colibriSub.is_suspended ? (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void onQuickSubscriberAction(
                                colibriSub,
                                "reactivate"
                              )
                            }
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-success-line bg-success-soft px-3 text-xs font-semibold text-success hover:opacity-90 transition cursor-pointer disabled:opacity-50"
                          >
                            <PlayCircle size={13} aria-hidden="true" />
                            <span>Reactivar</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onOpenDeleteSubscriber(colibriSub)}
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
                            disabled={isBusy}
                            onClick={() => onOpenGrantPayment(colibriSub)}
                            className="btn-primary min-h-9 !py-1 !px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Check size={13} aria-hidden="true" />
                            <span>Registrar pago</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenEditSubscriber(colibriSub.user_id)
                            }
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 text-xs font-medium text-ink hover:border-line-strong transition cursor-pointer"
                          >
                            <Pencil size={12} aria-hidden="true" />
                            <span>Editar</span>
                          </button>
                        </>
                      )
                    ) : contract ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onOpenContractHistory(contract)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 text-xs font-semibold text-ink hover:border-line-strong transition cursor-pointer disabled:opacity-50"
                        >
                          <History size={13} aria-hidden="true" />
                          <span>Historial</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onOpenEditContract(contract)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 text-xs font-medium text-ink hover:border-line-strong transition cursor-pointer disabled:opacity-50"
                        >
                          <Pencil size={12} aria-hidden="true" />
                          <span>Editar</span>
                        </button>
                      </>
                    ) : null}
                  </div>

                  {waUrl && !item.isPaused && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-muted hover:text-ink hover:bg-surface-soft transition"
                    >
                      <MessageCircle size={12} aria-hidden="true" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        /* Compact Single-Row List Mode */
        <ul className="space-y-2 tabular-nums">
          {filteredItems.map((item) => {
            const styles = badgeStylesForItem(item);
            const menuOpen = openMenuId === item.id;
            const colibriSub = item.colibriSubscriber;
            const contract = item.maintenanceContract;

            const isBusy = colibriSub
              ? busyId === `sub:${colibriSub.user_id}`
              : contract
                ? busyId === `rotate:${contract.id}` ||
                  busyId === `cancel:${contract.id}` ||
                  busyId === `delete:${contract.id}`
                : false;

            const aiBudgetGtq = colibriSub
              ? (colibriSub.monthly_usage.budgetGtq ??
                resolveSubscriberMonthlyBudgetGtq(
                  colibriSub.effective_tier,
                  colibriSub.monthly_ai_budget_gtq
                ))
              : 0;
            const aiCostGtq = colibriSub
              ? (colibriSub.monthly_usage.estimatedCostGtq ?? 0)
              : 0;
            const aiTokens = colibriSub
              ? (colibriSub.monthly_usage.totalTokens ?? 0)
              : 0;
            const aiPct = colibriSub
              ? typeof colibriSub.monthly_usage.usagePct === "number"
                ? colibriSub.monthly_usage.usagePct
                : 0
              : 0;
            const aiHigh = aiPct >= 80;
            const aiExhausted = aiPct >= 100;

            const waUrl = colibriSub
              ? buildWhatsAppRenewalUrl({
                  customerName:
                    colibriSub.customer_name || colibriSub.customer_email,
                  priceGtq: colibriSub.price_gtq,
                  effectiveTier: colibriSub.effective_tier,
                  daysRemaining: colibriSub.days_remaining,
                  accessUntil: colibriSub.access_until,
                })
              : null;

            const canDeleteContract = Boolean(
              contract &&
                (contract.status === "cancelled" ||
                  (contract.status === "pending_activation" &&
                    !contract.last_payment_at) ||
                  (item.status === "expired_trial" && !contract.last_payment_at))
            );

            return (
              <li
                key={item.id}
                className={`rounded-2xl border p-3.5 transition ${
                  item.isPaused
                    ? "border-line/70 bg-surface-soft/25 opacity-80 hover:opacity-100"
                    : "border-line bg-surface-soft/45 hover:border-line-strong"
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      aria-hidden="true"
                      className={`h-9 w-9 shrink-0 rounded-full border flex items-center justify-center text-xs font-bold ${styles.avatarCls}`}
                    >
                      {getInitials(item.clientName, item.clientEmail)}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (colibriSub) {
                              onOpenEditSubscriber(colibriSub.user_id);
                            } else if (contract) {
                              onOpenEditContract(contract);
                            }
                          }}
                          className="text-sm font-semibold text-ink hover:text-primary-bright transition truncate text-left cursor-pointer"
                        >
                          {item.clientName}
                        </button>

                        {selectedScope === "all" && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-muted">
                            {item.source === "maintenance" && (
                              <Boxes size={10} aria-hidden="true" />
                            )}
                            <span>{item.systemLabel}</span>
                          </span>
                        )}

                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${styles.cls}`}
                        >
                          {item.statusLabel}
                        </span>

                        {item.autoRenew && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
                            <CreditCard size={10} aria-hidden="true" />
                            Tarjeta auto
                          </span>
                        )}

                        {colibriSub && !colibriSub.is_suspended && aiHigh && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              aiExhausted
                                ? "border-danger-line bg-danger-soft text-danger-text"
                                : "border-warning-line bg-warning-soft text-warning"
                            }`}
                          >
                            {aiExhausted ? "Tope IA 100%" : `IA ${aiPct}%`}
                          </span>
                        )}
                      </div>

                      {item.subtitle && (
                        <p className="text-xs text-muted truncate">
                          {item.subtitle}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-subtle">
                        <span className="font-medium text-ink">
                          {formatMoney(item.amount, item.currency)}
                          {item.billingIntervalDays === 30
                            ? "/mes"
                            : ` / ${item.billingIntervalDays}d`}
                        </span>

                        {item.nextDateIsoOrYmd && !item.isPaused && (
                          <span>
                            {item.nextDateLabel}{" "}
                            {formatGuatemalaShortDateEs(item.nextDateIsoOrYmd)}
                          </span>
                        )}

                        {colibriSub && !colibriSub.is_suspended && (
                          <span>
                            IA: {aiPct}% ({formatMoney(aiCostGtq, "GTQ")}/
                            {formatMoney(aiBudgetGtq, "GTQ")}) ·{" "}
                            {colibriSub.monthly_usage.chatUsed} chat ·{" "}
                            {colibriSub.monthly_usage.ocrUsed} OCR ·{" "}
                            {colibriSub.monthly_usage.coachUsed} coach
                            {aiTokens > 0
                              ? ` · ${formatCompactTokenCount(aiTokens)} tok`
                              : ""}
                          </span>
                        )}

                        {item.lastPaymentInvoiceUrl && (
                          <a
                            href={item.lastPaymentInvoiceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-success hover:underline"
                          >
                            <ExternalLink size={10} aria-hidden="true" />
                            <span>FEL PDF</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  <div
                    ref={menuOpen ? menuContainerRef : undefined}
                    className="relative flex flex-wrap items-center gap-1.5 shrink-0"
                  >
                    {colibriSub ? (
                      colibriSub.is_suspended ? (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void onQuickSubscriberAction(
                                colibriSub,
                                "reactivate"
                              )
                            }
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-success-line bg-success-soft px-3 text-xs font-semibold text-success hover:opacity-90 transition cursor-pointer disabled:opacity-50"
                          >
                            <PlayCircle size={13} aria-hidden="true" />
                            <span>Reactivar</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onOpenDeleteSubscriber(colibriSub)}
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
                            disabled={isBusy}
                            onClick={() => onOpenGrantPayment(colibriSub)}
                            className="btn-primary min-h-9 !py-1 !px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Check size={13} aria-hidden="true" />
                            <span>Registrar pago</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenEditSubscriber(colibriSub.user_id)
                            }
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong transition cursor-pointer"
                          >
                            <Pencil size={12} aria-hidden="true" />
                            <span>Editar</span>
                          </button>
                        </>
                      )
                    ) : contract ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onOpenContractHistory(contract)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-semibold text-ink hover:border-line-strong transition cursor-pointer disabled:opacity-50"
                        >
                          <History size={13} aria-hidden="true" />
                          <span>Historial</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onOpenEditContract(contract)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong transition cursor-pointer disabled:opacity-50"
                        >
                          <Pencil size={12} aria-hidden="true" />
                          <span>Editar</span>
                        </button>
                      </>
                    ) : null}

                    <button
                      type="button"
                      aria-label={`Más acciones para ${item.clientName}`}
                      aria-expanded={menuOpen}
                      aria-haspopup="menu"
                      onClick={() =>
                        setOpenMenuId((cur) =>
                          cur === item.id ? null : item.id
                        )
                      }
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface-raised text-muted hover:text-ink hover:border-line-strong transition cursor-pointer"
                    >
                      <MoreHorizontal size={15} aria-hidden="true" />
                    </button>

                    {menuOpen &&
                      renderOverflowMenu(
                        item,
                        colibriSub,
                        contract,
                        waUrl,
                        canDeleteContract,
                        isBusy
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
