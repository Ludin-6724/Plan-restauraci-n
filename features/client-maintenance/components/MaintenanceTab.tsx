"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  History,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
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
} from "../types";
import { MaintenanceContractModal } from "./MaintenanceContractModal";

interface MaintenanceTabProps {
  onToast: (msg: string) => void;
}

function statusBadgeClass(status: ClientMaintenanceStatus): string {
  switch (status) {
    case "active":
      return "border-success-line bg-success-soft text-success";
    case "past_due":
      return "border-danger-line bg-danger-soft text-danger-text";
    case "pending_activation":
      return "border-info-line bg-info-soft text-info";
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
  const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  return d.toLocaleDateString("es-GT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function MaintenanceTab({ onToast }: MaintenanceTabProps) {
  const [contracts, setContracts] = useState<ClientMaintenanceContract[]>([]);
  const [summary, setSummary] = useState<ClientMaintenanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ClientMaintenanceContract | null>(null);
  const [tokenReveal, setTokenReveal] = useState<{
    contract: ClientMaintenanceContract;
    plainToken: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<"token" | "env" | null>(null);

  const [inspectingContract, setInspectingContract] =
    useState<ClientMaintenanceContract | null>(null);
  const [contractEvents, setContractEvents] = useState<ClientMaintenanceEvent[]>(
    []
  );
  const [loadingEvents, setLoadingEvents] = useState(false);

  const [confirmAction, setConfirmAction] = useState<{
    type: "rotate" | "cancel";
    contract: ClientMaintenanceContract;
  } | null>(null);

  const loadContracts = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/maintenance/contracts", {
        cache: "no-store",
      });
      const body = (await res.json().catch(() => null)) as {
        contracts?: ClientMaintenanceContract[];
        summary?: ClientMaintenanceSummary;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(
          body?.error || "No se pudieron cargar los contratos de mantenimiento."
        );
      }
      setContracts(body?.contracts ?? []);
      setSummary(body?.summary ?? null);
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
          summary?: ClientMaintenanceSummary;
          error?: string;
        } | null;
        if (cancelled) return;
        if (!res.ok) {
          throw new Error(
            body?.error || "No se pudieron cargar los contratos de mantenimiento."
          );
        }
        setContracts(body?.contracts ?? []);
        setSummary(body?.summary ?? null);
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

  const handleRotateToken = async (contract: ClientMaintenanceContract) => {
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
      setTokenReveal({
        contract: body.contract,
        plainToken: body.plain_token,
      });
      onToast("Token rotado. Actualiza el env en la app del cliente.");
      void loadContracts(true);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Error al rotar el token.");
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
      void loadContracts(true);
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Error al cancelar el contrato."
      );
    } finally {
      setBusyId(null);
    }
  };

  const copyText = async (value: string, key: "token" | "env") => {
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
      {/* Info banner */}
      <div className="rounded-xl border border-line bg-surface-soft/50 px-3.5 py-2.5 text-xs text-muted flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-start gap-2 min-w-0">
          <Wrench
            size={14}
            className="text-primary-bright shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <span>
            Cobros recurrentes de mantenimiento de apps de clientes vía{" "}
            <strong className="text-ink">Recurrente</strong>. Cada pago confirmado
            entra en <strong className="text-ink">Cuenta Recurrente</strong>,
            liquida la cuenta por cobrar actual y programa la siguiente.
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadContracts(true)}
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
            onClick={() => setCreating(true)}
            className="btn-primary min-h-9 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} aria-hidden="true" />
            Nuevo contrato
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-line bg-surface-soft/45 p-3">
            <span className="block text-[11px] text-subtle">
              Contratos activos
            </span>
            <p className="mt-1 text-lg font-semibold text-ink tabular-nums">
              {summary.activeCount}
              {summary.pendingCount > 0 && (
                <span className="ml-1.5 text-xs font-normal text-info">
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

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger-text flex items-center justify-between gap-2"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadContracts(true)}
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
      ) : contracts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface-soft/30 px-4 py-8 text-center space-y-2">
          <p className="text-sm font-medium text-ink">
            Aún no tienes contratos de mantenimiento configurados
          </p>
          <p className="text-xs text-muted max-w-md mx-auto">
            Crea un contrato (por ejemplo Q250 cada 30 días), obtén su token de
            integración y conéctalo a la app de tu cliente.
          </p>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="btn-primary min-h-10 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer mt-2"
          >
            <Plus size={14} aria-hidden="true" />
            Crear primer contrato
          </button>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {contracts.map((c) => {
            const isBusy =
              busyId === `rotate:${c.id}` || busyId === `cancel:${c.id}`;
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
                    <span className="block text-subtle">Próximo cobro</span>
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
                    <span className="block text-subtle">Suscripción Recurrente</span>
                    <span className="font-medium text-ink truncate block">
                      {c.provider_subscription_id || "Sin vincular"}
                    </span>
                  </div>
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
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      setConfirmAction({ type: "rotate", contract: c })
                    }
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-soft px-2.5 text-xs font-medium text-muted hover:text-ink cursor-pointer disabled:opacity-50"
                  >
                    <KeyRound size={13} aria-hidden="true" />
                    Rotar token
                  </button>
                  {c.status !== "cancelled" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setConfirmAction({ type: "cancel", contract: c })
                      }
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-danger-line bg-danger-soft/60 px-2.5 text-xs font-medium text-danger-text cursor-pointer disabled:opacity-50"
                    >
                      <XCircle size={13} aria-hidden="true" />
                      Cancelar
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Create / Edit Modal */}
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
              setTokenReveal({ contract, plainToken });
              onToast("Contrato creado y cuenta por cobrar registrada.");
            } else {
              onToast("Contrato actualizado.");
            }
            void loadContracts(true);
          }}
        />
      )}

      {/* One-time Token Reveal Modal */}
      {tokenReveal && (
        <FinanceModalFrame
          title="Token de integración (se muestra una sola vez)"
          subtitle={`${tokenReveal.contract.client_name} · ${tokenReveal.contract.project_name}`}
          onClose={() => {
            setTokenReveal(null);
            setCopiedKey(null);
          }}
          maxWidthClass="max-w-lg"
          footer={
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setTokenReveal(null);
                  setCopiedKey(null);
                }}
                className="btn-primary min-h-10 px-4 text-xs font-semibold cursor-pointer"
              >
                Ya lo guardé
              </button>
            </div>
          }
        >
          <div className="space-y-3.5 text-xs">
            <div className="rounded-xl border border-warning-line bg-warning-soft/35 px-3 py-2.5 text-warning flex items-start gap-2">
              <ShieldAlert size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Por seguridad solo guardamos el hash SHA-256. Copia estas variables
                ahora y colócalas como env vars <strong>solo de servidor</strong> en
                la app del cliente (nunca con <code>NEXT_PUBLIC_</code>).
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-muted">
                  Token de contrato
                </span>
                <button
                  type="button"
                  onClick={() => void copyText(tokenReveal.plainToken, "token")}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-ink underline cursor-pointer"
                >
                  {copiedKey === "token" ? (
                    <>
                      <Check size={12} aria-hidden="true" /> Copiado
                    </>
                  ) : (
                    <>
                      <Copy size={12} aria-hidden="true" /> Copiar token
                    </>
                  )}
                </button>
              </div>
              <pre className="rounded-xl border border-line bg-surface-soft p-2.5 text-[11px] text-ink overflow-x-auto select-all">
                {tokenReveal.plainToken}
              </pre>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-muted">
                  Variables de entorno para la app del cliente (Vercel)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      `BOSQUE_MAINTENANCE_API_URL=${apiOrigin}\nBOSQUE_MAINTENANCE_TOKEN=${tokenReveal.plainToken}`,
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
                {`BOSQUE_MAINTENANCE_API_URL=${apiOrigin}\nBOSQUE_MAINTENANCE_TOKEN=${tokenReveal.plainToken}`}
              </pre>
            </div>
          </div>
        </FinanceModalFrame>
      )}

      {/* Confirmation Modal for Rotate / Cancel */}
      {confirmAction && (
        <FinanceModalFrame
          title={
            confirmAction.type === "rotate"
              ? "¿Rotar token de integración?"
              : "¿Cancelar contrato de mantenimiento?"
          }
          subtitle={`${confirmAction.contract.client_name} · ${confirmAction.contract.project_name}`}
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
                onClick={() =>
                  confirmAction.type === "rotate"
                    ? void handleRotateToken(confirmAction.contract)
                    : void handleCancelContract(confirmAction.contract)
                }
                className={`min-h-9 rounded-xl px-3.5 text-xs font-semibold cursor-pointer ${
                  confirmAction.type === "cancel"
                    ? "border border-danger-line bg-danger-soft text-danger-text"
                    : "btn-primary"
                }`}
              >
                {confirmAction.type === "rotate"
                  ? "Sí, generar nuevo token"
                  : "Sí, cancelar contrato"}
              </button>
            </div>
          }
        >
          <p className="text-xs text-muted leading-relaxed">
            {confirmAction.type === "rotate"
              ? "El token anterior dejará de funcionar de inmediato. Tendrás que actualizar BOSQUE_MAINTENANCE_TOKEN en la app del cliente."
              : confirmAction.contract.provider_subscription_id
                ? "Se cancelará la suscripción automática en Recurrente y el contrato pasará a estado Cancelado. La cuenta por cobrar abierta se conservará para que tú decidas qué hacer con ella."
                : "El contrato pasará a estado Cancelado y la app del cliente ya no podrá iniciar nuevos checkouts."}
          </p>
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
                      </span>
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
