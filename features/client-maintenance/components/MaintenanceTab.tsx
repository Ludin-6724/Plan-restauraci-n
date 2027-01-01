"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Boxes,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  History,
  KeyRound,
  Landmark,
  Pencil,
  Percent,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Wallet,
  Wrench,
  XCircle,
} from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import { formatMoney } from "@/features/finance/types";
import {
  CLIENT_MAINTENANCE_EVENT_KIND_LABELS,
  CLIENT_MAINTENANCE_STATUS_LABELS,
  type ClientMaintenanceContract,
  type ClientMaintenanceEvent,
  type ClientMaintenanceStatus,
  type ClientMaintenanceSummary,
  type ExternalBillingApp,
  type MaintenanceRecurrenteAccountSnapshot,
} from "../types";
import { ExternalBillingAppModal } from "./ExternalBillingAppModal";
import { MaintenanceContractModal } from "./MaintenanceContractModal";

interface MaintenanceTabProps {
  onToast: (msg: string) => void;
  onMutated?: () => void;
  compactConfigMode?: boolean;
}

function statusBadgeClass(status: ClientMaintenanceStatus): string {
  switch (status) {
    case "active":
      return "border-success-line bg-success-soft text-success";
    case "trialing":
      return "border-info-line bg-info-soft text-info";
    case "past_due":
      return "border-danger-line bg-danger-soft text-danger-text";
    case "pending_activation":
      return "border-warning-line bg-warning-soft text-warning";
    case "cancelled":
    default:
      return "border-line bg-surface-soft text-subtle";
  }
}

function eventStatusBadgeClass(status: ClientMaintenanceEvent["status"]): string {
  switch (status) {
    case "processed":
      return "border-success-line bg-success-soft text-success";
    case "failed":
      return "border-danger-line bg-danger-soft text-danger-text";
    case "ignored":
      return "border-line bg-surface-soft text-subtle";
    case "received":
    default:
      return "border-warning-line bg-warning-soft text-warning";
  }
}

function formatIsoDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("es-GT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatYmdShort(ymd: string | null): string {
  if (!ymd) return "—";
  const parts = ymd.split("-");
  if (parts.length !== 3) return ymd;
  const d = new Date(
    Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
  );
  return d.toLocaleDateString("es-GT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function MaintenanceTab({
  onToast,
  onMutated,
  compactConfigMode = false,
}: MaintenanceTabProps) {
  const [contracts, setContracts] = useState<ClientMaintenanceContract[]>([]);
  const [apps, setApps] = useState<ExternalBillingApp[]>([]);
  const [summary, setSummary] = useState<ClientMaintenanceSummary | null>(null);
  const [recurrenteAccount, setRecurrenteAccount] =
    useState<MaintenanceRecurrenteAccountSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [appFilter, setAppFilter] = useState<"all" | "direct" | string>("all");

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ClientMaintenanceContract | null>(null);
  const [creatingApp, setCreatingApp] = useState(false);
  const [editingApp, setEditingApp] = useState<ExternalBillingApp | null>(null);

  const [secretReveal, setSecretReveal] = useState<{
    kind: "contract_token" | "app_key";
    title: string;
    subtitle: string;
    envName: "BOSQUE_MAINTENANCE_TOKEN" | "BOSQUE_BILLING_APP_KEY";
    secret: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<"secret" | "env" | null>(null);

  const [inspectingContract, setInspectingContract] =
    useState<ClientMaintenanceContract | null>(null);
  const [contractEvents, setContractEvents] = useState<ClientMaintenanceEvent[]>(
    []
  );
  const [loadingEvents, setLoadingEvents] = useState(false);

  const [confirmAction, setConfirmAction] = useState<
    | { type: "rotate_contract"; contract: ClientMaintenanceContract }
    | { type: "cancel_contract"; contract: ClientMaintenanceContract }
    | { type: "delete_contract"; contract: ClientMaintenanceContract }
    | { type: "rotate_app"; app: ExternalBillingApp }
    | { type: "delete_app"; app: ExternalBillingApp }
    | null
  >(null);
  const [deletePendingReceivable, setDeletePendingReceivable] = useState(true);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/maintenance/contracts", {
        cache: "no-store",
      });
      const body = (await res.json().catch(() => null)) as {
        contracts?: ClientMaintenanceContract[];
        apps?: ExternalBillingApp[];
        summary?: ClientMaintenanceSummary;
        recurrenteAccount?: MaintenanceRecurrenteAccountSnapshot | null;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(
          body?.error || "No se pudieron cargar los contratos de mantenimiento."
        );
      }
      setContracts(body?.contracts ?? []);
      setApps(body?.apps ?? []);
      setSummary(body?.summary ?? null);
      setRecurrenteAccount(body?.recurrenteAccount ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error cargando mantenimientos."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/maintenance/contracts", {
          cache: "no-store",
        });
        const body = (await res.json().catch(() => null)) as {
          contracts?: ClientMaintenanceContract[];
          apps?: ExternalBillingApp[];
          summary?: ClientMaintenanceSummary;
          recurrenteAccount?: MaintenanceRecurrenteAccountSnapshot | null;
          error?: string;
        } | null;
        if (cancelled) return;
        if (!res.ok) {
          throw new Error(
            body?.error || "No se pudieron cargar los contratos de mantenimiento."
          );
        }
        setContracts(body?.contracts ?? []);
        setApps(body?.apps ?? []);
        setSummary(body?.summary ?? null);
        setRecurrenteAccount(body?.recurrenteAccount ?? null);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Error cargando mantenimientos."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const appById = useMemo(() => {
    const map = new Map<string, ExternalBillingApp>();
    for (const a of apps) map.set(a.id, a);
    return map;
  }, [apps]);

  const filteredContracts = useMemo(() => {
    if (appFilter === "all") return contracts;
    if (appFilter === "direct") return contracts.filter((c) => !c.app_id);
    return contracts.filter((c) => c.app_id === appFilter);
  }, [contracts, appFilter]);

  const tenantCountsByApp = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of contracts) {
      if (c.app_id) {
        counts.set(c.app_id, (counts.get(c.app_id) ?? 0) + 1);
      }
    }
    return counts;
  }, [contracts]);

  const openHistory = async (contract: ClientMaintenanceContract) => {
    setInspectingContract(contract);
    setContractEvents([]);
    setLoadingEvents(true);
    try {
      const res = await fetch(`/api/maintenance/contracts/${contract.id}`, {
        cache: "no-store",
      });
      const body = (await res.json().catch(() => null)) as {
        contract?: ClientMaintenanceContract;
        events?: ClientMaintenanceEvent[];
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo cargar el historial.");
      }
      if (body?.contract) setInspectingContract(body.contract);
      setContractEvents(body?.events ?? []);
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Error al cargar el historial."
      );
    } finally {
      setLoadingEvents(false);
    }
  };

  const handleRecordEventFees = async (contractId: string, eventId: string) => {
    setBusyId(`fees:${eventId}`);
    try {
      const res = await fetch(`/api/maintenance/contracts/${contractId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "record_event_fees",
          event_id: eventId,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        alreadyRecorded?: boolean;
        totalFees?: number;
        currency?: string;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(
          body?.error || "No se pudieron registrar las comisiones del cobro."
        );
      }
      onToast(
        body?.alreadyRecorded
          ? "Estas comisiones ya estaban descontadas en Cuenta Recurrente."
          : `Comisiones (${formatMoney(body?.totalFees ?? 0, body?.currency ?? "GTQ")}) descontadas de Cuenta Recurrente.`
      );
      await loadData(true);
      onMutated?.();
      if (inspectingContract?.id === contractId) {
        void openHistory(inspectingContract);
      }
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Error registrando comisiones."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRotateContractToken = async (
    contract: ClientMaintenanceContract
  ) => {
    setBusyId(`rotate:${contract.id}`);
    setConfirmAction(null);
    try {
      const res = await fetch(`/api/maintenance/contracts/${contract.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rotate_token" }),
      });
      const body = (await res.json().catch(() => null)) as {
        contract?: ClientMaintenanceContract;
        plain_token?: string;
        error?: string;
      } | null;
      if (!res.ok || !body?.contract || !body?.plain_token) {
        throw new Error(body?.error || "No se pudo rotar el token.");
      }
      setSecretReveal({
        kind: "contract_token",
        title: "Token de contrato (se muestra una sola vez)",
        subtitle: `${body.contract.client_name} · ${body.contract.project_name}`,
        envName: "BOSQUE_MAINTENANCE_TOKEN",
        secret: body.plain_token,
      });
      onToast("Token rotado. Actualiza el env en la app del cliente.");
      void loadData(true);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Error al rotar el token.");
    } finally {
      setBusyId(null);
    }
  };

  const handleRotateAppKey = async (app: ExternalBillingApp) => {
    setBusyId(`rotate_app:${app.id}`);
    setConfirmAction(null);
    try {
      const res = await fetch(`/api/maintenance/apps/${app.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rotate_key" }),
      });
      const body = (await res.json().catch(() => null)) as {
        app?: ExternalBillingApp;
        plain_api_key?: string;
        error?: string;
      } | null;
      if (!res.ok || !body?.app || !body?.plain_api_key) {
        throw new Error(body?.error || "No se pudo rotar la llave API.");
      }
      setSecretReveal({
        kind: "app_key",
        title: "Llave de App SaaS (se muestra una sola vez)",
        subtitle: `${body.app.display_name} (${body.app.slug})`,
        envName: "BOSQUE_BILLING_APP_KEY",
        secret: body.plain_api_key,
      });
      onToast("Llave API rotada. Actualiza BOSQUE_BILLING_APP_KEY en Vercel.");
      void loadData(true);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Error al rotar la llave.");
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelContract = async (contract: ClientMaintenanceContract) => {
    setBusyId(`cancel:${contract.id}`);
    setConfirmAction(null);
    try {
      const res = await fetch(`/api/maintenance/contracts/${contract.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const body = (await res.json().catch(() => null)) as {
        contract?: ClientMaintenanceContract;
        recurrenteCancelMode?: string;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo cancelar el contrato.");
      }
      onToast(
        body?.recurrenteCancelMode && body.recurrenteCancelMode !== "none"
          ? "Contrato y suscripción de Recurrente cancelados."
          : "Contrato marcado como cancelado."
      );
      void loadData(true);
      onMutated?.();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Error al cancelar el contrato."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteContract = async (contract: ClientMaintenanceContract) => {
    setBusyId(`delete:${contract.id}`);
    setConfirmAction(null);
    try {
      const res = await fetch(`/api/maintenance/contracts/${contract.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          delete_pending_receivable: deletePendingReceivable,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        deletedPendingReceivable?: boolean;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo eliminar el contrato.");
      }
      onToast(
        body?.deletedPendingReceivable
          ? "Contrato y cuenta por cobrar pendiente eliminados."
          : "Contrato eliminado."
      );
      void loadData(true);
      onMutated?.();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Error al eliminar el contrato."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteApp = async (app: ExternalBillingApp) => {
    setBusyId(`delete_app:${app.id}`);
    setConfirmAction(null);
    try {
      const res = await fetch(`/api/maintenance/apps/${app.id}`, {
        method: "DELETE",
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo eliminar la app.");
      }
      onToast(`App «${app.display_name}» eliminada.`);
      if (appFilter === app.id) setAppFilter("all");
      void loadData(true);
      onMutated?.();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Error al eliminar la app."
      );
    } finally {
      setBusyId(null);
    }
  };

  const copyText = async (value: string, key: "secret" | "env") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((cur) => (cur === key ? null : cur));
      }, 2200);
    } catch {
      onToast("No se pudo copiar al portapapeles.");
    }
  };

  const apiOrigin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://plan-restauraci-n.vercel.app";

  return (
    <div className="space-y-4">
      {/* Info banner + actions */}
      <div className="rounded-xl border border-line bg-surface-soft/50 px-3.5 py-2.5 text-xs text-muted flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-start gap-2 min-w-0">
          <Wrench
            size={14}
            className="text-primary-bright shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <span>
            {compactConfigMode ? (
              <>
                Configuración técnica de <strong className="text-ink">Apps SaaS conectadas</strong>{" "}
                (llaves API, precios y orígenes) y contratos de mantenimiento directos vía{" "}
                <strong className="text-ink">Recurrente</strong>.
              </>
            ) : (
              <>
                Hub central de cobros vía <strong className="text-ink">Recurrente</strong>{" "}
                para contratos de mantenimiento y apps SaaS conectadas. Cada pago entra
                en <strong className="text-ink">Cuenta Recurrente</strong> y genera la
                siguiente cuenta por cobrar.
              </>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadData(true)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-medium text-muted hover:text-ink cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              size={13}
              className={refreshing ? "animate-spin" : ""}
              aria-hidden="true"
            />
            Actualizar
          </button>
          <button
            type="button"
            onClick={() => setCreatingApp(true)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line-strong bg-surface-raised px-3 text-xs font-semibold text-ink hover:bg-hover cursor-pointer"
          >
            <Boxes size={14} aria-hidden="true" />
            Conectar App SaaS
          </button>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="btn-primary min-h-9 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} aria-hidden="true" />
            Nuevo contrato
          </button>
        </div>
      </div>

      {/* Connected Multi-Tenant SaaS Apps */}
      {apps.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-ink flex items-center gap-1.5">
              <Boxes size={14} aria-hidden="true" />
              Apps SaaS conectadas ({apps.length})
            </h3>
            <span className="text-[11px] text-subtle">
              1 llave API por app → N clientes separados automáticamente
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {apps.map((app) => {
              const count = tenantCountsByApp.get(app.id) ?? 0;
              const appBusy = busyId === `rotate_app:${app.id}`;
              return (
                <div
                  key={app.id}
                  className="rounded-xl border border-line bg-surface-raised p-3 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <strong className="text-ink truncate">
                          {app.display_name}
                        </strong>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            app.active
                              ? "border-success-line bg-success-soft text-success"
                              : "border-line bg-surface-soft text-subtle"
                          }`}
                        >
                          {app.active ? "Activa" : "Inactiva"}
                        </span>
                      </div>
                      <p className="text-[11px] text-subtle break-all">
                        <code>{app.slug}</code> · {app.allowed_return_origin}
                      </p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="font-semibold text-ink">
                        {formatMoney(app.default_amount, app.default_currency)}
                      </p>
                      <p className="text-[10px] text-subtle">
                        c/{app.default_interval_days}d ·{" "}
                        {app.trial_days > 0
                          ? `${app.trial_days}d prueba`
                          : "sin prueba"}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-line">
                    <span className="text-[11px] text-muted tabular-nums">
                      {count} {count === 1 ? "tenant" : "tenants"} registrados
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={appBusy}
                        onClick={() => setEditingApp(app)}
                        className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-line bg-surface-soft px-2 text-[11px] font-medium text-muted hover:text-ink cursor-pointer disabled:opacity-50"
                      >
                        <Pencil size={11} aria-hidden="true" />
                        Editar
                      </button>
                      <button
                        type="button"
                        disabled={appBusy}
                        onClick={() =>
                          setConfirmAction({ type: "rotate_app", app })
                        }
                        className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-line bg-surface-soft px-2 text-[11px] font-medium text-muted hover:text-ink cursor-pointer disabled:opacity-50"
                      >
                        <KeyRound size={11} aria-hidden="true" />
                        Rotar llave
                      </button>
                      {!app.active && count === 0 && (
                        <button
                          type="button"
                          disabled={appBusy}
                          onClick={() =>
                            setConfirmAction({ type: "delete_app", app })
                          }
                          className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-danger-line bg-danger-soft/60 px-2 text-[11px] font-medium text-danger-text cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 size={11} aria-hidden="true" />
                          Eliminar
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* KPI Strip */}
      {!compactConfigMode && summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-line bg-surface-soft/45 p-3">
            <span className="block text-[11px] text-subtle">
              Contratos activos
            </span>
            <p className="mt-1 text-lg font-semibold text-ink tabular-nums">
              {summary.activeCount}
              {summary.trialingCount > 0 && (
                <span className="ml-1.5 text-xs font-normal text-info">
                  +{summary.trialingCount} prueba
                </span>
              )}
              {summary.pendingCount > 0 && (
                <span className="ml-1.5 text-xs font-normal text-warning">
                  +{summary.pendingCount} pend.
                </span>
              )}
            </p>
          </div>

          <div className="rounded-xl border border-line bg-surface-soft/45 p-3">
            <span className="block text-[11px] text-subtle">
              Recurrente (eq. 30d)
            </span>
            <p className="mt-1 text-lg font-semibold text-success tabular-nums">
              {formatMoney(summary.recurring30dGtq, "GTQ")}
            </p>
            {summary.recurring30dUsd > 0 && (
              <span className="block text-[11px] text-muted tabular-nums">
                + {formatMoney(summary.recurring30dUsd, "USD")}
              </span>
            )}
          </div>

          <div
            className={`rounded-xl border p-3 ${
              summary.pastDueCount > 0
                ? "border-danger-line bg-danger-soft/40"
                : "border-line bg-surface-soft/45"
            }`}
          >
            <span className="block text-[11px] text-subtle">Atrasados</span>
            <p
              className={`mt-1 text-lg font-semibold tabular-nums ${
                summary.pastDueCount > 0 ? "text-danger-text" : "text-ink"
              }`}
            >
              {summary.pastDueCount}
            </p>
          </div>

          <div className="rounded-xl border border-line bg-surface-soft/45 p-3">
            <span className="block text-[11px] text-subtle">Próximo cobro</span>
            <p className="mt-1 text-sm font-semibold text-ink tabular-nums">
              {formatYmdShort(summary.nextDueDate)}
            </p>
            {summary.nextDueClient && (
              <span className="block text-[11px] text-muted truncate">
                {summary.nextDueClient}
              </span>
            )}
          </div>
        </div>
      )}

      {/* App Filter Pills */}
      {apps.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setAppFilter("all")}
            className={`rounded-full border px-3 py-1 text-[11px] font-medium cursor-pointer ${
              appFilter === "all"
                ? "border-line-strong bg-surface-raised text-ink"
                : "border-line bg-surface-soft text-muted hover:text-ink"
            }`}
          >
            Todos ({contracts.length})
          </button>
          <button
            type="button"
            onClick={() => setAppFilter("direct")}
            className={`rounded-full border px-3 py-1 text-[11px] font-medium cursor-pointer ${
              appFilter === "direct"
                ? "border-line-strong bg-surface-raised text-ink"
                : "border-line bg-surface-soft text-muted hover:text-ink"
            }`}
          >
            Directos ({contracts.filter((c) => !c.app_id).length})
          </button>
          {apps.map((app) => (
            <button
              key={app.id}
              type="button"
              onClick={() => setAppFilter(app.id)}
              className={`rounded-full border px-3 py-1 text-[11px] font-medium cursor-pointer ${
                appFilter === app.id
                  ? "border-line-strong bg-surface-raised text-ink"
                  : "border-line bg-surface-soft text-muted hover:text-ink"
              }`}
            >
              {app.display_name} ({tenantCountsByApp.get(app.id) ?? 0})
            </button>
          ))}
        </div>
      )}

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger-text flex items-center justify-between gap-2"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadData(true)}
            className="underline cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Contracts list */}
      {loading ? (
        <div className="space-y-2.5" aria-busy="true">
          <div className="h-24 rounded-xl border border-line bg-surface-soft/50 animate-pulse" />
          <div className="h-24 rounded-xl border border-line bg-surface-soft/50 animate-pulse" />
        </div>
      ) : filteredContracts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface-soft/30 px-4 py-8 text-center space-y-2">
          <p className="text-sm font-medium text-ink">
            {contracts.length === 0
              ? "Aún no tienes contratos ni tenants registrados"
              : "No hay contratos en este filtro"}
          </p>
          <p className="text-xs text-muted max-w-md mx-auto">
            Conecta una App SaaS (1 llave para todos sus clientes) o crea un
            contrato de mantenimiento directo.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreatingApp(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line-strong bg-surface-raised px-4 text-xs font-semibold text-ink cursor-pointer"
            >
              <Boxes size={14} aria-hidden="true" />
              Conectar App SaaS
            </button>
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="btn-primary min-h-10 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              Crear contrato directo
            </button>
          </div>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {filteredContracts.map((c) => {
            const isBusy =
              busyId === `rotate:${c.id}` ||
              busyId === `cancel:${c.id}` ||
              busyId === `delete:${c.id}`;
            const canDelete =
              c.status === "cancelled" ||
              (c.status === "pending_activation" && !c.last_payment_at);
            const parentApp = c.app_id ? appById.get(c.app_id) : null;
            return (
              <li
                key={c.id}
                className="rounded-xl border border-line bg-surface-raised p-3.5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-ink">
                        {c.client_name}
                      </h3>
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusBadgeClass(c.status)}`}
                      >
                        {CLIENT_MAINTENANCE_STATUS_LABELS[c.status]}
                      </span>
                      {parentApp && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-medium text-muted">
                          <Boxes size={10} aria-hidden="true" />
                          {parentApp.display_name}
                          {c.external_tenant_id
                            ? ` · #${c.external_tenant_id}`
                            : ""}
                        </span>
                      )}
                      {c.consecutive_failures > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-danger-line bg-danger-soft px-2 py-0.5 text-[11px] font-medium text-danger-text">
                          <AlertTriangle size={11} aria-hidden="true" />
                          {c.consecutive_failures}{" "}
                          {c.consecutive_failures === 1 ? "fallo" : "fallos"}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted">
                      {c.project_name}
                      {c.client_email ? ` · ${c.client_email}` : ""}
                    </p>
                    <p className="text-[11px] text-subtle break-all">
                      Origen permitido: {c.allowed_return_origin}
                    </p>
                  </div>

                  <div className="text-right tabular-nums shrink-0">
                    <p className="text-base font-semibold text-ink">
                      {formatMoney(c.amount, c.currency)}
                    </p>
                    <p className="text-[11px] text-subtle">
                      Cada {c.billing_interval_days} días
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-lg border border-line bg-surface-soft/40 px-3 py-2 text-[11px] tabular-nums">
                  <div>
                    <span className="block text-subtle">
                      {c.status === "trialing"
                        ? "Fin de prueba / 1er cobro"
                        : "Próximo cobro"}
                    </span>
                    <span className="font-medium text-ink inline-flex items-center gap-1">
                      <CalendarClock size={12} aria-hidden="true" />
                      {formatYmdShort(c.next_due_date)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-subtle">Último pago</span>
                    <span className="font-medium text-ink">
                      {c.last_payment_at
                        ? `${formatIsoDate(c.last_payment_at)}${
                            c.last_payment_amount
                              ? ` (${formatMoney(c.last_payment_amount, c.currency)})`
                              : ""
                          }`
                        : "Sin pagos aún"}
                    </span>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <span className="block text-subtle">
                      Suscripción Recurrente
                    </span>
                    <span className="font-medium text-ink truncate block font-mono text-[10px]">
                      {c.provider_subscription_id || "Sin vincular"}
                    </span>
                  </div>
                </div>

                {/* Auto-collection, Fee Breakdown & Direct FEL Traceability Strip */}
                {c.latest_payment ? (
                  <div className="rounded-xl border border-success-line/55 bg-success-soft/25 px-3 py-2.5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-success font-semibold">
                        <CheckCircle2 size={13} aria-hidden="true" />
                        <span>
                          Cobro automático acreditado en{" "}
                          {recurrenteAccount?.name || "Cuenta Recurrente"}
                        </span>
                        {c.latest_payment.receivable_id && (
                          <span className="font-normal text-muted">
                            · CxC cobrada automáticamente
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {c.latest_payment.invoice_url && (
                          <a
                            href={c.latest_payment.invoice_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-success-line bg-surface-raised px-2.5 text-[11px] font-semibold text-success hover:bg-success-soft/50 transition"
                          >
                            <ExternalLink size={11} aria-hidden="true" />
                            <span>Ver FEL PDF</span>
                          </a>
                        )}
                        {c.latest_payment.total_fees &&
                          c.latest_payment.total_fees > 0 &&
                          (c.latest_payment.fee_recorded ? (
                            <span className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-success-line/60 bg-surface-raised px-2 text-[11px] font-medium text-success">
                              <Check size={11} aria-hidden="true" />
                              <span>Comisiones descontadas</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={
                                busyId === `fees:${c.latest_payment.event_id}`
                              }
                              onClick={() =>
                                void handleRecordEventFees(
                                  c.id,
                                  c.latest_payment!.event_id
                                )
                              }
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-warning-line bg-surface-raised px-2.5 text-[11px] font-semibold text-warning hover:bg-warning-soft/50 transition cursor-pointer disabled:opacity-50"
                            >
                              <Percent size={11} aria-hidden="true" />
                              <span>
                                {busyId === `fees:${c.latest_payment.event_id}`
                                  ? "Registrando…"
                                  : `Descontar comisiones (${formatMoney(c.latest_payment.total_fees, c.latest_payment.currency)})`}
                              </span>
                            </button>
                          ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted tabular-nums">
                      <span>
                        Bruto SAT:{" "}
                        <strong className="text-ink">
                          {formatMoney(
                            c.latest_payment.gross_amount,
                            c.latest_payment.currency
                          )}
                        </strong>
                      </span>
                      {c.latest_payment.gateway_fee !== null && (
                        <span title="Comisión de pasarela de tarjeta cobrada por Recurrente (ej. 4.5% + Q2.00 en GTQ)">
                          Pasarela Recurrente:{" "}
                          <strong className="text-ink">
                            −{formatMoney(c.latest_payment.gateway_fee, "GTQ")}
                          </strong>
                        </span>
                      )}
                      {c.latest_payment.fel_fee !== null && (
                        <span title="Tarifa de certificación automática de factura FEL con INFILE">
                          FEL INFILE:{" "}
                          <strong className="text-ink">
                            −{formatMoney(c.latest_payment.fel_fee, "GTQ")}
                          </strong>
                        </span>
                      )}
                      {c.latest_payment.net_amount !== null && (
                        <span className="text-success font-semibold">
                          Neto real:{" "}
                          {formatMoney(
                            c.latest_payment.net_amount,
                            c.latest_payment.currency
                          )}
                        </span>
                      )}
                      {c.latest_payment.card_label && (
                        <span>{c.latest_payment.card_label}</span>
                      )}
                      {c.latest_payment.receipt_number && (
                        <span className="font-mono text-[10px]">
                          Recibo #{c.latest_payment.receipt_number}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  c.current_receivable_id &&
                  c.status !== "cancelled" && (
                    <div className="rounded-xl border border-line bg-surface-soft/35 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                      <span>
                        Cuenta por cobrar programada para{" "}
                        <strong className="text-ink">
                          {formatYmdShort(c.next_due_date)}
                        </strong>{" "}
                        · se cobrará sola al entrar el pago en Recurrente.
                      </span>
                      <Link
                        href="/finanzas?tab=cobrar"
                        className="inline-flex items-center gap-1 font-semibold text-primary-bright hover:underline shrink-0"
                      >
                        <Wallet size={11} aria-hidden="true" />
                        <span>Ver en Por cobrar</span>
                      </Link>
                    </div>
                  )
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {recurrenteAccount && c.latest_payment && (
                      <Link
                        href={`/finanzas?tab=tarjetas&scanCard=${recurrenteAccount.id}`}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-soft px-2.5 text-[11px] font-medium text-muted hover:text-ink transition"
                      >
                        <Camera size={12} aria-hidden="true" />
                        <span>Cuadrar con foto</span>
                      </Link>
                    )}
                    {recurrenteAccount && (
                      <Link
                        href="/finanzas?tab=tarjetas"
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-soft px-2.5 text-[11px] font-medium text-muted hover:text-ink transition"
                      >
                        <Landmark size={12} aria-hidden="true" />
                        <span>Ver Cuenta Recurrente</span>
                      </Link>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void openHistory(c)}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-soft px-2.5 text-xs font-medium text-muted hover:text-ink cursor-pointer disabled:opacity-50"
                  >
                    <History size={13} aria-hidden="true" />
                    Historial
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setEditing(c)}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-soft px-2.5 text-xs font-medium text-muted hover:text-ink cursor-pointer disabled:opacity-50"
                  >
                    <Pencil size={13} aria-hidden="true" />
                    Editar
                  </button>
                  {!c.app_id && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setConfirmAction({ type: "rotate_contract", contract: c })
                      }
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-soft px-2.5 text-xs font-medium text-muted hover:text-ink cursor-pointer disabled:opacity-50"
                    >
                      <KeyRound size={13} aria-hidden="true" />
                      Rotar token
                    </button>
                  )}
                  {c.status !== "cancelled" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setConfirmAction({ type: "cancel_contract", contract: c })
                      }
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-danger-line bg-danger-soft/60 px-2.5 text-xs font-medium text-danger-text cursor-pointer disabled:opacity-50"
                    >
                      <XCircle size={13} aria-hidden="true" />
                      Cancelar
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setDeletePendingReceivable(true);
                        setConfirmAction({ type: "delete_contract", contract: c });
                      }}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-danger-line bg-danger-soft px-2.5 text-xs font-semibold text-danger-text cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      Eliminar
                    </button>
                  )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Create / Edit Direct Contract Modal */}
      {(creating || editing) && (
        <MaintenanceContractModal
          contract={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={({ contract, plainToken }) => {
            setCreating(false);
            setEditing(null);
            if (plainToken) {
              setSecretReveal({
                kind: "contract_token",
                title: "Token de contrato (se muestra una sola vez)",
                subtitle: `${contract.client_name} · ${contract.project_name}`,
                envName: "BOSQUE_MAINTENANCE_TOKEN",
                secret: plainToken,
              });
              onToast("Contrato creado y cuenta por cobrar registrada.");
            } else {
              onToast("Contrato actualizado.");
            }
            void loadData(true);
            onMutated?.();
          }}
        />
      )}

      {/* Create / Edit Connected SaaS App Modal */}
      {(creatingApp || editingApp) && (
        <ExternalBillingAppModal
          app={editingApp}
          onClose={() => {
            setCreatingApp(false);
            setEditingApp(null);
          }}
          onSaved={({ app, plainApiKey }) => {
            setCreatingApp(false);
            setEditingApp(null);
            if (plainApiKey) {
              setSecretReveal({
                kind: "app_key",
                title: "Llave de App SaaS (se muestra una sola vez)",
                subtitle: `${app.display_name} (${app.slug})`,
                envName: "BOSQUE_BILLING_APP_KEY",
                secret: plainApiKey,
              });
              onToast("App SaaS conectada. Copia su llave API para Vercel.");
            } else {
              onToast("App SaaS actualizada.");
            }
            void loadData(true);
            onMutated?.();
          }}
        />
      )}

      {/* One-time Secret Reveal Modal (Contract Token or App API Key) */}
      {secretReveal && (
        <FinanceModalFrame
          title={secretReveal.title}
          subtitle={secretReveal.subtitle}
          onClose={() => {
            setSecretReveal(null);
            setCopiedKey(null);
          }}
          maxWidthClass="max-w-lg"
          footer={
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setSecretReveal(null);
                  setCopiedKey(null);
                }}
                className="btn-primary min-h-10 px-4 text-xs font-semibold cursor-pointer"
              >
                Ya la guardé
              </button>
            </div>
          }
        >
          <div className="space-y-3.5 text-xs">
            <div className="rounded-xl border border-warning-line bg-warning-soft/35 px-3 py-2.5 text-warning flex items-start gap-2">
              <ShieldAlert
                size={15}
                className="shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Por seguridad solo guardamos el hash SHA-256. Coloca estas variables
                en Vercel como variables <strong>solo de servidor</strong> (nunca
                con <code>NEXT_PUBLIC_</code>).
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-muted">
                  {secretReveal.envName}
                </span>
                <button
                  type="button"
                  onClick={() => void copyText(secretReveal.secret, "secret")}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-ink underline cursor-pointer"
                >
                  {copiedKey === "secret" ? (
                    <>
                      <Check size={12} aria-hidden="true" /> Copiado
                    </>
                  ) : (
                    <>
                      <Copy size={12} aria-hidden="true" /> Copiar
                    </>
                  )}
                </button>
              </div>
              <pre className="rounded-xl border border-line bg-surface-soft p-2.5 text-[11px] text-ink overflow-x-auto select-all">
                {secretReveal.secret}
              </pre>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-muted">
                  Bloque .env para Vercel
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      `BOSQUE_MAINTENANCE_API_URL=${apiOrigin}\n${secretReveal.envName}=${secretReveal.secret}`,
                      "env"
                    )
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-ink underline cursor-pointer"
                >
                  {copiedKey === "env" ? (
                    <>
                      <Check size={12} aria-hidden="true" /> Copiado
                    </>
                  ) : (
                    <>
                      <Copy size={12} aria-hidden="true" /> Copiar bloque .env
                    </>
                  )}
                </button>
              </div>
              <pre className="rounded-xl border border-line bg-surface-soft p-2.5 text-[11px] text-ink overflow-x-auto select-all">
                {`BOSQUE_MAINTENANCE_API_URL=${apiOrigin}\n${secretReveal.envName}=${secretReveal.secret}`}
              </pre>
            </div>
          </div>
        </FinanceModalFrame>
      )}

      {/* Confirmation Modal */}
      {confirmAction && (
        <FinanceModalFrame
          title={
            confirmAction.type === "rotate_app"
              ? "¿Rotar llave API de la app SaaS?"
              : confirmAction.type === "delete_app"
                ? "¿Eliminar app SaaS desconectada?"
                : confirmAction.type === "rotate_contract"
                  ? "¿Rotar token del contrato?"
                  : confirmAction.type === "delete_contract"
                    ? "¿Eliminar contrato permanentemente?"
                    : "¿Cancelar contrato?"
          }
          subtitle={
            confirmAction.type === "rotate_app" ||
            confirmAction.type === "delete_app"
              ? `${confirmAction.app.display_name} (${confirmAction.app.slug})`
              : `${confirmAction.contract.client_name} · ${confirmAction.contract.project_name}`
          }
          onClose={() => setConfirmAction(null)}
          maxWidthClass="max-w-md"
          footer={
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="min-h-9 rounded-xl border border-line bg-surface-soft px-3.5 text-xs font-medium text-muted hover:text-ink cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmAction.type === "rotate_app") {
                    void handleRotateAppKey(confirmAction.app);
                  } else if (confirmAction.type === "delete_app") {
                    void handleDeleteApp(confirmAction.app);
                  } else if (confirmAction.type === "rotate_contract") {
                    void handleRotateContractToken(confirmAction.contract);
                  } else if (confirmAction.type === "delete_contract") {
                    void handleDeleteContract(confirmAction.contract);
                  } else {
                    void handleCancelContract(confirmAction.contract);
                  }
                }}
                className={`min-h-9 rounded-xl px-3.5 text-xs font-semibold cursor-pointer ${
                  confirmAction.type === "cancel_contract" ||
                  confirmAction.type === "delete_contract" ||
                  confirmAction.type === "delete_app"
                    ? "border border-danger-line bg-danger-soft text-danger-text"
                    : "btn-primary"
                }`}
              >
                {confirmAction.type === "cancel_contract"
                  ? "Sí, cancelar contrato"
                  : confirmAction.type === "delete_contract"
                    ? "Sí, eliminar contrato"
                    : confirmAction.type === "delete_app"
                      ? "Sí, eliminar app"
                      : "Sí, rotar ahora"}
              </button>
            </div>
          }
        >
          <div className="space-y-3 text-xs text-muted leading-relaxed">
            <p>
              {confirmAction.type === "rotate_app"
                ? "La llave anterior dejará de funcionar de inmediato para todos los tenants de esta app hasta actualizar BOSQUE_BILLING_APP_KEY en Vercel."
                : confirmAction.type === "delete_app"
                  ? "Se eliminará esta app SaaS desconectada de forma permanente."
                  : confirmAction.type === "rotate_contract"
                    ? "El token anterior dejará de funcionar de inmediato. Tendrás que actualizar BOSQUE_MAINTENANCE_TOKEN en la app del cliente."
                    : confirmAction.type === "delete_contract"
                      ? "Se borrará este registro de contrato. Los ingresos y eventos contables ya pagados (si existen) se conservan intactos."
                      : confirmAction.contract.provider_subscription_id
                        ? "Se cancelará la suscripción automática en Recurrente y el contrato pasará a estado Cancelado."
                        : "El contrato pasará a estado Cancelado y ya no podrá iniciar nuevos checkouts."}
            </p>
            {confirmAction.type === "delete_contract" &&
              confirmAction.contract.current_receivable_id && (
                <label className="flex items-center gap-2 rounded-xl border border-line bg-surface-soft/50 px-3 py-2 text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deletePendingReceivable}
                    onChange={(e) =>
                      setDeletePendingReceivable(e.target.checked)
                    }
                    className="h-4 w-4 rounded border-line"
                  />
                  <span>
                    También eliminar su cuenta por cobrar pendiente en Finanzas
                    (si no tiene abonos).
                  </span>
                </label>
              )}
          </div>
        </FinanceModalFrame>
      )}

      {/* History / Events Modal */}
      {inspectingContract && (
        <FinanceModalFrame
          title={`Historial · ${inspectingContract.client_name}`}
          subtitle={`${inspectingContract.project_name} · ${formatMoney(inspectingContract.amount, inspectingContract.currency)} cada ${inspectingContract.billing_interval_days}d`}
          onClose={() => setInspectingContract(null)}
          maxWidthClass="max-w-2xl"
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-xl border border-line bg-surface-soft/45 p-3">
              <div>
                <span className="block text-[11px] text-subtle">Estado</span>
                <strong className="text-ink">
                  {CLIENT_MAINTENANCE_STATUS_LABELS[inspectingContract.status]}
                </strong>
              </div>
              <div>
                <span className="block text-[11px] text-subtle">Facturado SAT</span>
                <strong className="text-ink">
                  {inspectingContract.is_invoiced ? "Sí" : "No"}
                </strong>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <span className="block text-[11px] text-subtle">
                  ID Suscripción
                </span>
                <strong className="text-ink break-all">
                  {inspectingContract.provider_subscription_id || "—"}
                </strong>
              </div>
            </div>

            {loadingEvents ? (
              <div className="h-32 rounded-xl border border-line bg-surface-soft/50 animate-pulse" />
            ) : contractEvents.length === 0 ? (
              <p className="rounded-xl border border-line bg-surface-soft/35 p-4 text-center text-muted">
                Aún no se han recibido eventos de webhook para este contrato.
              </p>
            ) : (
              <ul className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
                {contractEvents.map((ev) => (
                  <li
                    key={ev.id}
                    className="rounded-xl border border-line bg-surface-raised p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-ink">
                          {CLIENT_MAINTENANCE_EVENT_KIND_LABELS[ev.kind]}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${eventStatusBadgeClass(ev.status)}`}
                        >
                          {ev.status}
                        </span>
                      </div>
                      <span className="text-[11px] text-subtle tabular-nums">
                        {formatIsoDate(ev.created_at)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                      <span className="tabular-nums">
                        {ev.amount !== null
                          ? formatMoney(ev.amount, ev.currency)
                          : "—"}{" "}
                        · <code>{ev.event_type}</code>
                        {ev.receipt_number ? ` · #${ev.receipt_number}` : ""}
                        {ev.card_label ? ` · ${ev.card_label}` : ""}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {ev.kind === "payment_succeeded" &&
                          ev.status === "processed" &&
                          ev.total_fees &&
                          ev.total_fees > 0 &&
                          inspectingContract &&
                          (ev.fee_recorded ? (
                            <span className="text-success font-medium">
                              Comisiones descontadas
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busyId === `fees:${ev.id}`}
                              onClick={() =>
                                void handleRecordEventFees(
                                  inspectingContract.id,
                                  ev.id
                                )
                              }
                              className="inline-flex items-center gap-1 text-warning underline font-medium cursor-pointer disabled:opacity-50"
                            >
                              {busyId === `fees:${ev.id}`
                                ? "Registrando…"
                                : `Descontar ${formatMoney(ev.total_fees, ev.currency)}`}
                            </button>
                          ))}
                        {ev.invoice_url && (
                          <a
                            href={ev.invoice_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-info underline"
                          >
                            Ver FEL
                            <ExternalLink size={11} aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </div>

                    {ev.kind === "payment_succeeded" &&
                      ev.total_fees !== null &&
                      ev.total_fees !== undefined &&
                      ev.total_fees > 0 && (
                        <p className="text-[11px] text-subtle tabular-nums">
                          {ev.gateway_fee !== null && ev.gateway_fee !== undefined
                            ? `Recurrente −${formatMoney(ev.gateway_fee, "GTQ")}`
                            : ""}
                          {ev.gateway_fee && ev.fel_fee ? " · " : ""}
                          {ev.fel_fee !== null && ev.fel_fee !== undefined
                            ? `FEL INFILE −${formatMoney(ev.fel_fee, "GTQ")}`
                            : ""}
                          {ev.net_amount !== null && ev.net_amount !== undefined
                            ? ` → Neto ${formatMoney(ev.net_amount, ev.currency)}`
                            : ""}
                        </p>
                      )}

                    {ev.error_message && (
                      <p className="text-[11px] text-warning">
                        Nota: {ev.error_message}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </FinanceModalFrame>
      )}
    </div>
  );
}
