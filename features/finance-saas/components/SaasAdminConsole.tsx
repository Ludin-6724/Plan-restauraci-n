"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Boxes,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Landmark,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { GlassCard, PrimaryButton, TextInput } from "@/components/ui/Glass";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import {
  formatMoney,
  type FinanceAccountWithCycle,
} from "@/features/finance/types";
import {
  CLIENT_MAINTENANCE_EVENT_KIND_LABELS,
  CLIENT_MAINTENANCE_STATUS_LABELS,
  type ClientMaintenanceContract,
  type ClientMaintenanceEvent,
  type ExternalBillingApp,
} from "@/features/client-maintenance/types";
import { MaintenanceContractModal } from "@/features/client-maintenance/components/MaintenanceContractModal";
import { pickDefaultSaasBankAccountId } from "../utils/saas-admin-metrics";
import {
  buildCancellationFeedbackCsv,
  buildUnifiedPaymentsCsv,
  buildUnifiedSubscriptionsCsv,
} from "../utils/saas-csv";
import {
  computeSaasHubView,
  formatGuatemalaShortDateEs,
  toGuatemalaMonthKey,
  type SaasSystemScope,
} from "../utils/saas-hub-metrics";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  type FinancePaymentProofWithCustomer,
  type SaasBankTransferDetails,
  type SaasBillingEventAdminView,
  type SaasCancellationFeedbackAdminView,
  type SaasChurnSummary,
  type SaasDashboardSummary,
  type SaasSubscriberAdminView,
  type SaasSystemHealthStatus,
} from "../types";
import { SaasAiStudioBalanceCard } from "./SaasAiStudioBalanceCard";
import { SaasChurnFeedbackTab } from "./SaasChurnFeedbackTab";
import { SaasDeleteSubscriberModal } from "./SaasDeleteSubscriberModal";
import { SaasGrantPaymentModal } from "./SaasGrantPaymentModal";
import { SaasHubFilterBar } from "./SaasHubFilterBar";
import { SaasKpiStrip, type KpiDrilldownKey } from "./SaasKpiStrip";
import { SaasSystemsBreakdown } from "./SaasSystemsBreakdown";
import { SaasUnifiedPaymentsTab } from "./SaasUnifiedPaymentsTab";
import {
  SaasUnifiedSubscriptionsTab,
  type UnifiedSubscriptionFilter,
} from "./SaasUnifiedSubscriptionsTab";
import { SubscriberEditModal } from "./SubscriberEditModal";

const MaintenanceTab = dynamic(
  () =>
    import("@/features/client-maintenance/components/MaintenanceTab").then(
      (mod) => mod.MaintenanceTab
    ),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-2.5" aria-busy="true">
        <div className="h-24 rounded-xl border border-line bg-surface-soft/50 animate-pulse" />
        <div className="h-24 rounded-xl border border-line bg-surface-soft/50 animate-pulse" />
      </div>
    ),
  }
);

const SatInvoicesTab = dynamic(
  () =>
    import("@/features/sat-invoices/components/SatInvoicesTab").then(
      (mod) => mod.SatInvoicesTab
    ),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-2.5" aria-busy="true">
        <div className="h-24 rounded-xl border border-line bg-surface-soft/50 animate-pulse" />
        <div className="h-24 rounded-xl border border-line bg-surface-soft/50 animate-pulse" />
      </div>
    ),
  }
);

type ConsoleTab =
  | "subscriptions"
  | "payments"
  | "invoices"
  | "cancellations"
  | "apps";

function triggerCsvDownload(filename: string, csvContent: string) {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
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

export function SaasAdminConsole({
  liquidAccounts,
  onMutated,
  onToast,
}: {
  liquidAccounts: FinanceAccountWithCycle[];
  onMutated?: () => void;
  onToast: (msg: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [selectedScope, setSelectedScope] = useState<SaasSystemScope>("all");
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    toGuatemalaMonthKey(new Date())
  );
  const [fxUsdToGtq, setFxUsdToGtq] = useState<number>(7.75);

  const [proofs, setProofs] = useState<FinancePaymentProofWithCustomer[]>([]);
  const [subscribers, setSubscribers] = useState<SaasSubscriberAdminView[]>([]);
  const [billingEvents, setBillingEvents] = useState<SaasBillingEventAdminView[]>([]);
  const [maintenanceContracts, setMaintenanceContracts] = useState<
    ClientMaintenanceContract[]
  >([]);
  const [externalApps, setExternalApps] = useState<ExternalBillingApp[]>([]);
  const [cancellationFeedback, setCancellationFeedback] = useState<
    SaasCancellationFeedbackAdminView[]
  >([]);
  const [churnSummary, setChurnSummary] = useState<SaasChurnSummary | null>(null);
  const [summary, setSummary] = useState<SaasDashboardSummary | null>(null);
  const [bankDetails, setBankDetails] = useState<SaasBankTransferDetails | null>(
    null
  );
  const [health, setHealth] = useState<SaasSystemHealthStatus | null>(null);

  const [targetAccountId, setTargetAccountId] = useState<string>("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ConsoleTab>("subscriptions");
  const initialTabChosenRef = useRef(false);
  const [pendingFelCount, setPendingFelCount] = useState<number | undefined>(
    undefined
  );

  const [subSearch, setSubSearch] = useState("");
  const [subFilter, setSubFilter] = useState<UnifiedSubscriptionFilter>("all");
  const [activeDrilldown, setActiveDrilldown] = useState<KpiDrilldownKey | null>(
    null
  );

  // Header menus / collapsible drawers
  const [healthExpanded, setHealthExpanded] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const [configOpen, setConfigOpen] = useState(false);

  // Colibrí modals
  const [inspectingProof, setInspectingProof] =
    useState<FinancePaymentProofWithCustomer | null>(null);
  const [editingSubscriberId, setEditingSubscriberId] = useState<string | null>(null);
  const [grantingSubscriber, setGrantingSubscriber] =
    useState<SaasSubscriberAdminView | null>(null);
  const [deletingSubscriber, setDeletingSubscriber] =
    useState<SaasSubscriberAdminView | null>(null);

  // Connected App / Contract modals (used directly from unified Subscriptions tab)
  const [editingContract, setEditingContract] =
    useState<ClientMaintenanceContract | null>(null);
  const [inspectingContract, setInspectingContract] =
    useState<ClientMaintenanceContract | null>(null);
  const [contractEvents, setContractEvents] = useState<ClientMaintenanceEvent[]>([]);
  const [loadingContractEvents, setLoadingContractEvents] = useState(false);
  const [confirmContractAction, setConfirmContractAction] = useState<
    | { type: "rotate"; contract: ClientMaintenanceContract }
    | { type: "cancel"; contract: ClientMaintenanceContract }
    | { type: "delete"; contract: ClientMaintenanceContract }
    | null
  >(null);
  const [deletePendingReceivable, setDeletePendingReceivable] = useState(true);
  const [tokenReveal, setTokenReveal] = useState<{
    subtitle: string;
    secret: string;
  } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  // Bank & pricing config state
  const [bankName, setBankName] = useState("");
  const [accountType, setAccountType] = useState("Monetaria");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [founderPrice, setFounderPrice] = useState(
    String(DEFAULT_FOUNDER_PRICE_GTQ)
  );
  const [cardPrice, setCardPrice] = useState("");
  const [savingBank, setSavingBank] = useState(false);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExportMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [exportMenuOpen]);

  const loadDashboard = useCallback(
    async (monthOverride?: string, isManualRefresh = false) => {
      const targetMonth = monthOverride ?? selectedMonth;
      setLoadError(null);
      if (isManualRefresh) setRefreshing(true);
      try {
        const res = await fetch(
          `/api/saas/admin/proofs?month=${encodeURIComponent(targetMonth)}`,
          { cache: "no-store" }
        );
        const body = (await res.json().catch(() => null)) as {
          selectedMonth?: string;
          fxUsdToGtq?: number;
          proofs?: FinancePaymentProofWithCustomer[];
          subscribers?: SaasSubscriberAdminView[];
          billingEvents?: SaasBillingEventAdminView[];
          maintenanceContracts?: ClientMaintenanceContract[];
          externalApps?: ExternalBillingApp[];
          cancellationFeedback?: SaasCancellationFeedbackAdminView[];
          churnSummary?: SaasChurnSummary;
          summary?: SaasDashboardSummary;
          bankDetails?: SaasBankTransferDetails;
          health?: SaasSystemHealthStatus;
          error?: string;
        } | null;

        if (!res.ok || !body) {
          throw new Error(
            body?.error ||
              `Error cargando consola de suscriptores (HTTP ${res.status}).`
          );
        }

        const nextProofs = body.proofs ?? [];
        const nextEvents = body.billingEvents ?? [];
        setProofs(nextProofs);
        setSubscribers(body.subscribers ?? []);
        setBillingEvents(nextEvents);
        setMaintenanceContracts(body.maintenanceContracts ?? []);
        setExternalApps(body.externalApps ?? []);
        setCancellationFeedback(body.cancellationFeedback ?? []);
        if (body.fxUsdToGtq && Number.isFinite(body.fxUsdToGtq)) {
          setFxUsdToGtq(body.fxUsdToGtq);
        }
        if (body.churnSummary) setChurnSummary(body.churnSummary);
        if (body.summary) setSummary(body.summary);
        if (body.health) setHealth(body.health);
        if (body.bankDetails) {
          setBankDetails(body.bankDetails);
          setBankName(body.bankDetails.bankName);
          setAccountType(body.bankDetails.accountType || "Monetaria");
          setAccountNumber(body.bankDetails.accountNumber);
          setAccountHolder(body.bankDetails.accountHolder);
          setFounderPrice(
            String(body.bankDetails.founderPriceGtq || DEFAULT_FOUNDER_PRICE_GTQ)
          );
          setCardPrice(
            body.bankDetails.cardPriceGtq &&
              body.bankDetails.cardPriceGtq !== body.bankDetails.founderPriceGtq
              ? String(body.bankDetails.cardPriceGtq)
              : ""
          );
        }

        if (!initialTabChosenRef.current) {
          initialTabChosenRef.current = true;
          const hasPending = nextProofs.some((p) => p.status === "pending");
          const hasUnclaimed = nextEvents.some((e) => e.status === "unclaimed");
          if (hasPending || hasUnclaimed) {
            setActiveTab("payments");
          } else {
            setActiveTab("subscriptions");
          }
        }
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : "No se pudo cargar el panel de suscriptores."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedMonth]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (cancelled) return;
      await loadDashboard(selectedMonth, false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadDashboard, selectedMonth]);

  const effectiveScope: SaasSystemScope = useMemo(() => {
    if (selectedScope === "all" || selectedScope === "colibri") {
      return selectedScope;
    }
    if (selectedScope === "direct") {
      return maintenanceContracts.some((c) => !c.app_id) ? "direct" : "all";
    }
    const appId = selectedScope.slice("app:".length);
    return externalApps.some((a) => a.id === appId) ? selectedScope : "all";
  }, [selectedScope, externalApps, maintenanceContracts]);

  // Single Source of Truth computation across KPIs, System Breakdown, Trend, Subscriptions & Payments
  const hubView = useMemo(
    () =>
      computeSaasHubView({
        subscribers,
        proofs,
        billingEvents,
        maintenanceContracts,
        externalApps,
        churnSummary,
        selectedMonth,
        scope: effectiveScope,
        fxUsdToGtq,
      }),
    [
      subscribers,
      proofs,
      billingEvents,
      maintenanceContracts,
      externalApps,
      churnSummary,
      selectedMonth,
      effectiveScope,
      fxUsdToGtq,
    ]
  );

  const smartDefaultAccountId = useMemo(
    () => pickDefaultSaasBankAccountId(liquidAccounts, bankDetails?.bankName),
    [liquidAccounts, bankDetails?.bankName]
  );
  const effectiveTargetAccountId = targetAccountId || smartDefaultAccountId;

  const pendingProofs = useMemo(
    () => proofs.filter((p) => p.status === "pending"),
    [proofs]
  );
  const unclaimedEvents = useMemo(
    () => billingEvents.filter((e) => e.status === "unclaimed"),
    [billingEvents]
  );

  const editingSubscriber = useMemo(
    () => subscribers.find((s) => s.user_id === editingSubscriberId) ?? null,
    [subscribers, editingSubscriberId]
  );

  const healthItems = useMemo(() => {
    if (!health) return [];
    return [
      { ok: health.recurrenteConfigured, label: "Recurrente API" },
      { ok: health.webhookConfigured, label: "Webhook Svix" },
      { ok: health.bankConfigured, label: "Banco transferencia" },
      { ok: health.smtpConfigured, label: "Correo SMTP" },
      { ok: health.webPushConfigured, label: "Alertas Push" },
    ];
  }, [health]);

  const healthyCount = healthItems.filter((h) => h.ok).length;
  const allSystemsHealthy =
    healthItems.length > 0 && healthyCount === healthItems.length;

  const pendingPaymentsAttention =
    hubView.kpis.pendingProofsCount + hubView.kpis.unclaimedEventsCount;
  const paymentsTabCount =
    pendingPaymentsAttention > 0
      ? pendingPaymentsAttention
      : hubView.kpis.paymentsCount;

  const handleSelectMonth = (nextMonth: string) => {
    if (nextMonth === selectedMonth) return;
    setSelectedMonth(nextMonth);
    setRefreshing(true);
  };

  const handleSelectDrilldown = (key: KpiDrilldownKey) => {
    setActiveDrilldown(key);
    if (key === "collected") {
      setActiveTab("payments");
    } else if (key === "mrr") {
      setActiveTab("subscriptions");
      setSubFilter("active");
    } else if (key === "trial") {
      setActiveTab("subscriptions");
      setSubFilter(hubView.kpis.expiringSoonCount > 0 ? "expiring" : "trial");
    } else if (key === "attention") {
      if (pendingPaymentsAttention > 0) {
        setActiveTab("payments");
      } else if (
        hubView.kpis.pastDueCount > 0 ||
        hubView.kpis.expiredCount > 0 ||
        hubView.kpis.expiredTrialCount > 0
      ) {
        setActiveTab("subscriptions");
        setSubFilter("attention");
      } else if (hubView.kpis.unreviewedFeedbackCount > 0) {
        setActiveTab("cancellations");
      } else {
        setActiveTab("subscriptions");
        setSubFilter(hubView.kpis.pausedCount > 0 ? "paused" : "all");
      }
    }
  };

  const handleRecordMaintenanceFees = async (
    contractId: string,
    eventId: string
  ) => {
    setBusyId(`fees:${eventId}`);
    setActionError(null);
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
          ? "Estas comisiones ya estaban registradas en Cuenta Recurrente."
          : `Comisiones (${formatMoney(body?.totalFees ?? 0, body?.currency ?? "GTQ")}) descontadas de Cuenta Recurrente.`
      );
      await loadDashboard(selectedMonth, true);
      if (inspectingContract?.id === contractId) {
        void openContractHistory(inspectingContract);
      }
      onMutated?.();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Error registrando comisiones."
      );
    } finally {
      setBusyId(null);
    }
  };

  const openContractHistory = async (contract: ClientMaintenanceContract) => {
    setInspectingContract(contract);
    setContractEvents([]);
    setLoadingContractEvents(true);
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
      setLoadingContractEvents(false);
    }
  };

  const handleContractConfirmAction = async () => {
    if (!confirmContractAction) return;
    const { type, contract } = confirmContractAction;
    setConfirmContractAction(null);
    setActionError(null);
    setBusyId(`${type}:${contract.id}`);

    try {
      if (type === "rotate") {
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
        if (!res.ok || !body?.plain_token) {
          throw new Error(body?.error || "No se pudo rotar el token.");
        }
        setTokenReveal({
          subtitle: `${contract.client_name} · ${contract.project_name}`,
          secret: body.plain_token,
        });
        onToast("Token rotado. Actualiza BOSQUE_MAINTENANCE_TOKEN en la app cliente.");
      } else if (type === "cancel") {
        const res = await fetch(`/api/maintenance/contracts/${contract.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "cancel" }),
        });
        const body = (await res.json().catch(() => null)) as {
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
      } else if (type === "delete") {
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
      }
      await loadDashboard(selectedMonth, true);
      onMutated?.();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Error actualizando contrato."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewProof = async (
    proof: FinancePaymentProofWithCustomer,
    decision: "approve" | "reject",
    rejectNote: string
  ) => {
    setBusyId(proof.id);
    setActionError(null);
    try {
      const res = await fetch(`/api/saas/admin/proofs/${proof.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          toAccountId:
            decision === "approve" ? effectiveTargetAccountId || null : null,
          notes: decision === "reject" ? rejectNote : undefined,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo procesar la revisión.");
      }
      setInspectingProof((cur) => (cur?.id === proof.id ? null : cur));
      onToast(
        decision === "approve"
          ? `Pago confirmado (${proof.customer_name} · Q${proof.amount_gtq.toFixed(2)}). Plan activado 30 días e ingreso registrado.`
          : `Comprobante de ${proof.customer_name} rechazado.`
      );
      await loadDashboard(selectedMonth, true);
      onMutated?.();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Error revisando boleta."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickSubscriberAction = async (
    sub: SaasSubscriberAdminView,
    action: "extend_trial" | "grant_courtesy" | "suspend" | "reactivate",
    opts?: { days?: number }
  ) => {
    setBusyId(`sub:${sub.user_id}`);
    setActionError(null);
    try {
      const res = await fetch(`/api/saas/admin/subscribers/${sub.user_id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          days: opts?.days,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo actualizar el suscriptor.");
      }
      const label = sub.customer_name || sub.customer_email;
      if (action === "extend_trial") {
        onToast(`${label}: prueba extendida +${opts?.days ?? 7} días.`);
      } else if (action === "grant_courtesy") {
        onToast(`${label}: cortesía +${opts?.days ?? 30} días activada (Q0).`);
      } else if (action === "suspend") {
        onToast(`${label}: acceso de IA pausado.`);
      } else {
        onToast(`${label}: acceso reactivado.`);
      }
      await loadDashboard(selectedMonth, true);
      onMutated?.();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Error gestionando suscriptor."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleClaimUnclaimed = async (
    event: SaasBillingEventAdminView,
    targetUserId: string
  ) => {
    if (!targetUserId) {
      setActionError("Selecciona primero el cliente al que pertenece este pago.");
      return;
    }
    setBusyId(`claim:${event.id}`);
    setActionError(null);
    try {
      const res = await fetch(
        `/api/saas/admin/billing-events/${event.id}/claim`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetUserId,
            toAccountId: effectiveTargetAccountId || null,
          }),
        }
      );
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo vincular el pago.");
      }
      onToast("Pago con tarjeta vinculado y 30 días activados correctamente.");
      await loadDashboard(selectedMonth, true);
      onMutated?.();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Error vinculando pago sin reclamar."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleInvoiceAction = async (params: {
    source: "card" | "transfer";
    recordId: string;
    taxInvoiceUrl?: string;
    syncFromRecurrente?: boolean;
  }) => {
    setBusyId(`inv:${params.source}:${params.recordId}`);
    setActionError(null);
    try {
      const res = await fetch("/api/saas/admin/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const body = (await res.json().catch(() => null)) as {
        taxInvoiceUrl?: string;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo actualizar la factura FEL.");
      }
      onToast(
        params.syncFromRecurrente
          ? "Factura FEL sincronizada desde Recurrente."
          : body?.taxInvoiceUrl
            ? "Enlace de factura FEL guardado y visible para el cliente."
            : "Enlace de factura eliminado."
      );
      await loadDashboard(selectedMonth, true);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Error con factura FEL."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBank(true);
    setActionError(null);
    try {
      const parsedCardPrice =
        cardPrice.trim() === "" ? 0 : Math.max(0, Number(cardPrice) || 0);
      const res = await fetch("/api/saas/admin/proofs", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankName: bankName.trim(),
          accountType: accountType.trim() || "Monetaria",
          accountNumber: accountNumber.trim(),
          accountHolder: accountHolder.trim(),
          founderPriceGtq: Math.max(
            1,
            Number(founderPrice) || DEFAULT_FOUNDER_PRICE_GTQ
          ),
          cardPriceGtq: parsedCardPrice,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        bankDetails?: SaasBankTransferDetails;
        error?: string;
      } | null;
      if (!res.ok || !body?.bankDetails) {
        throw new Error(
          body?.error || "No se pudieron guardar los datos de cobro."
        );
      }
      setBankDetails(body.bankDetails);
      setConfigOpen(false);
      onToast("Configuración de cobros SaaS guardada.");
      await loadDashboard(selectedMonth, true);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Error guardando datos."
      );
    } finally {
      setSavingBank(false);
    }
  };

  const handleExportSubscriptions = () => {
    const scopeSlug =
      effectiveScope === "all"
        ? "hub-saas"
        : effectiveScope.replace(/[^a-z0-9]+/gi, "-");
    triggerCsvDownload(
      `suscripciones-${scopeSlug}-${selectedMonth}.csv`,
      buildUnifiedSubscriptionsCsv(hubView.scopedSubscriptions)
    );
    setExportMenuOpen(false);
    onToast("CSV de suscripciones descargado.");
  };

  const handleExportPayments = () => {
    const scopeSlug =
      effectiveScope === "all"
        ? "hub-saas"
        : effectiveScope.replace(/[^a-z0-9]+/gi, "-");
    triggerCsvDownload(
      `cobros-${scopeSlug}-${selectedMonth}.csv`,
      buildUnifiedPaymentsCsv(hubView.scopedPayments)
    );
    setExportMenuOpen(false);
    onToast("CSV de cobros, comisiones y neto descargado.");
  };

  const handleExportCancellationFeedback = () => {
    triggerCsvDownload(
      `cancelaciones-feedback-${selectedMonth}.csv`,
      buildCancellationFeedbackCsv(cancellationFeedback)
    );
    setExportMenuOpen(false);
    onToast("Feedback de cancelaciones exportado a CSV.");
  };

  // Explicit Loading Skeleton
  if (loading) {
    return (
      <div
        className="space-y-4 pb-8"
        aria-busy="true"
        aria-label="Cargando panel de suscriptores"
      >
        <div className="h-14 rounded-2xl border border-line bg-surface-raised animate-pulse" />
        <div className="h-12 rounded-2xl border border-line bg-surface-raised animate-pulse" />
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-2xl border border-line bg-surface-raised animate-pulse"
            />
          ))}
        </div>
        <div className="h-64 rounded-2xl border border-line bg-surface-raised animate-pulse" />
      </div>
    );
  }

  // Explicit Error State with Retry
  if (loadError) {
    return (
      <GlassCard className="border-danger-line bg-danger-soft/35 space-y-3">
        <div className="flex items-start gap-2.5 text-danger-text">
          <AlertTriangle
            size={18}
            className="shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <h2 className="text-sm font-semibold">
              No se pudo cargar el Panel de Suscriptores
            </h2>
            <p className="text-xs opacity-90">{loadError}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadDashboard(selectedMonth, false);
            }}
            className="btn-primary min-h-10 px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>Reintentar</span>
          </button>
          <Link
            href="/finanzas"
            className="btn-secondary min-h-10 px-4 text-xs inline-flex items-center gap-1.5"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span>Volver a Finanzas</span>
          </Link>
        </div>
      </GlassCard>
    );
  }

  return (
    <div className="space-y-4 pb-8">
      {/* Compact Operate-Mode Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-ink flex items-center gap-2">
            <ShieldCheck
              size={20}
              className="text-primary-bright shrink-0"
              aria-hidden="true"
            />
            <span>Hub SaaS · Suscriptores y Cobros</span>
          </h1>
          <p className="text-xs text-muted">
            Colibrí Finanzas, apps SaaS conectadas, Cuenta Recurrente y facturas FEL.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {healthItems.length > 0 && (
            <button
              type="button"
              aria-expanded={healthExpanded}
              onClick={() => setHealthExpanded((v) => !v)}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition cursor-pointer ${
                allSystemsHealthy
                  ? "border-success-line/70 bg-success-soft/50 text-success hover:border-success-line"
                  : "border-warning-line bg-warning-soft text-warning"
              }`}
            >
              {allSystemsHealthy ? (
                <CheckCircle2 size={13} aria-hidden="true" />
              ) : (
                <AlertTriangle size={13} aria-hidden="true" />
              )}
              <span>
                Sistemas {healthyCount}/{healthItems.length}
              </span>
              <ChevronDown
                size={12}
                className={`transition-transform ${healthExpanded ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
          )}

          <button
            type="button"
            onClick={() => setConfigOpen((v) => !v)}
            aria-expanded={configOpen}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 text-xs font-semibold text-ink hover:border-line-strong transition cursor-pointer"
          >
            <Landmark
              size={13}
              className="text-primary-bright"
              aria-hidden="true"
            />
            <span>
              {bankDetails?.isConfigured ? "Configurar cobros" : "Configurar banco"}
            </span>
            <ChevronDown
              size={12}
              className={`transition-transform ${configOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>

          {/* Consolidated Export Dropdown */}
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              aria-expanded={exportMenuOpen}
              aria-haspopup="menu"
              onClick={() => setExportMenuOpen((v) => !v)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong transition cursor-pointer"
            >
              <Download size={13} aria-hidden="true" />
              <span>Exportar</span>
              <ChevronDown
                size={12}
                className={`transition-transform ${exportMenuOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
            {exportMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-10 z-30 w-52 rounded-xl border border-line-strong bg-surface-raised p-1.5 shadow-xl space-y-0.5 text-xs"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportSubscriptions}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft cursor-pointer"
                >
                  <Users size={13} className="text-muted" aria-hidden="true" />
                  <span>Suscripciones (CSV)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportPayments}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft cursor-pointer"
                >
                  <CreditCard
                    size={13}
                    className="text-muted"
                    aria-hidden="true"
                  />
                  <span>Cobros y neto (CSV)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportCancellationFeedback}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft cursor-pointer"
                >
                  <MessageCircle
                    size={13}
                    className="text-muted"
                    aria-hidden="true"
                  />
                  <span>Cancelaciones (CSV)</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadDashboard(selectedMonth, true)}
            aria-label="Actualizar panel de suscriptores"
            title="Actualizar datos"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface-raised text-muted hover:text-ink hover:border-line-strong transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              size={14}
              className={refreshing ? "animate-spin" : ""}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Expandable System Health Drawer */}
      {(healthExpanded || (!allSystemsHealthy && healthItems.length > 0)) && (
        <div
          aria-label="Diagnóstico de pasarela y notificaciones"
          className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-soft/50 px-3 py-2 text-[11px]"
        >
          {healthItems.map((item) => (
            <span
              key={item.label}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium ${
                item.ok
                  ? "border-success-line/70 bg-success-soft/60 text-success"
                  : "border-warning-line bg-warning-soft text-warning"
              }`}
            >
              {item.ok ? (
                <CheckCircle2 size={11} aria-hidden="true" />
              ) : (
                <AlertTriangle size={11} aria-hidden="true" />
              )}
              <span>{item.label}</span>
            </span>
          ))}
        </div>
      )}

      {/* Collapsible Bank Transfer & Pricing Config */}
      {configOpen && (
        <GlassCard className="border-line-strong">
          <form onSubmit={(e) => void handleSaveBank(e)} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">
                Cuenta bancaria para transferencias (0% comisión) y precios mensuales de Colibrí
              </p>
              <span className="text-[11px] text-subtle">
                Se muestra al cliente dentro de «Mi Plan»
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <TextInput
                label="Banco"
                value={bankName}
                onChange={setBankName}
                placeholder="Ej. Banco Industrial…"
              />
              <TextInput
                label="Tipo de cuenta"
                value={accountType}
                onChange={setAccountType}
                placeholder="Monetaria o Ahorro…"
              />
              <TextInput
                label="Número de cuenta"
                value={accountNumber}
                onChange={setAccountNumber}
                placeholder="Ej. 000-000000-0…"
              />
              <TextInput
                label="Titular"
                value={accountHolder}
                onChange={setAccountHolder}
                placeholder="Nombre completo…"
              />
            </div>
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="w-44">
                <TextInput
                  label="Precio transferencia (Q)"
                  type="number"
                  value={founderPrice}
                  onChange={setFounderPrice}
                />
              </div>
              <div className="w-48">
                <TextInput
                  label="Precio tarjeta auto (Q, opcional)"
                  type="number"
                  value={cardPrice}
                  onChange={setCardPrice}
                  placeholder="Vacío = igual"
                />
              </div>
              <PrimaryButton type="submit" disabled={savingBank}>
                {savingBank ? "Guardando…" : "Guardar configuración"}
              </PrimaryButton>
            </div>
          </form>
        </GlassCard>
      )}

      {/* Global System Scope + Guatemala Period Month Bar */}
      <SaasHubFilterBar
        systems={hubView.systems}
        selectedScope={effectiveScope}
        onSelectScope={(next) => {
          setSelectedScope(next);
          setActiveDrilldown(null);
        }}
        selectedMonth={selectedMonth}
        currentMonthGt={hubView.currentMonthGt}
        onSelectMonth={handleSelectMonth}
        loadingMonth={refreshing}
      />

      {/* 4 Balanced, Scoped & Contradiction-Free KPI Cards */}
      <SaasKpiStrip
        kpis={hubView.kpis}
        systems={hubView.systems}
        activeDrilldown={activeDrilldown}
        onSelectDrilldown={handleSelectDrilldown}
      />

      {/* Comparative Multi-SaaS Breakdown + 6-Month Trend */}
      <SaasSystemsBreakdown
        systems={hubView.systems}
        monthlyTrend={hubView.monthlyTrend}
        selectedScope={effectiveScope}
        selectedMonth={selectedMonth}
        onSelectScope={(next) => {
          setSelectedScope(next);
          setActiveDrilldown(null);
        }}
        onSelectMonth={handleSelectMonth}
      />

      {/* Live Cuenta Recurrente & Period Reconciliation Strip */}
      {summary?.recurrenteAccount && (
        <div
          aria-label="Estado de Cuenta Recurrente y accesos rápidos a Finanzas"
          className="rounded-2xl border border-line bg-surface-raised px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0 tabular-nums">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-line bg-surface-soft text-primary-bright shrink-0">
                <Landmark size={15} aria-hidden="true" />
              </span>
              <div>
                <span className="block text-[11px] text-subtle leading-tight">
                  {summary.recurrenteAccount.name}
                </span>
                <strong className="text-sm font-bold text-ink">
                  {formatMoney(
                    summary.recurrenteAccount.currentBalance,
                    summary.recurrenteAccount.currency
                  )}
                </strong>
              </div>
            </div>

            {hubView.kpis.cardCollectedGrossGtq > 0 && (
              <span className="text-[11px] text-muted">
                Neto tarjeta ({hubView.kpis.selectedMonthLabel}):{" "}
                <strong className="text-success">
                  {formatMoney(hubView.kpis.cardCollectedNetGtq, "GTQ")}
                </strong>
              </span>
            )}

            {hubView.kpis.cardFeesGtq > 0 && (
              <span className="text-[11px] text-muted">
                Comisiones ({hubView.kpis.selectedMonthLabel}):{" "}
                <strong className="text-warning">
                  −{formatMoney(hubView.kpis.cardFeesGtq, "GTQ")}
                </strong>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <Link
              href={`/finanzas?tab=tarjetas&scanCard=${summary.recurrenteAccount.id}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 text-xs font-medium text-ink hover:border-line-strong hover:bg-hover transition"
            >
              <Camera size={13} className="text-primary-bright" aria-hidden="true" />
              <span>Arqueo con foto</span>
            </Link>
            <Link
              href="/finanzas?tab=tarjetas"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 text-xs font-medium text-ink hover:border-line-strong hover:bg-hover transition"
            >
              <ArrowRightLeft size={13} className="text-muted" aria-hidden="true" />
              <span>Cuentas / Retirar</span>
            </Link>
            <Link
              href="/finanzas?tab=cobrar"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 text-xs font-medium text-ink hover:border-line-strong hover:bg-hover transition"
            >
              <Wallet size={13} className="text-muted" aria-hidden="true" />
              <span>Por cobrar</span>
            </Link>
          </div>
        </div>
      )}

      {/* Real-Time Global Google AI Studio Balance & Low-Balance Monitor */}
      <SaasAiStudioBalanceCard onToast={onToast} />

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger-text flex items-center justify-between gap-2"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-xs underline cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Main Console Card — 5 Clean, Non-Overflowing Tabs */}
      <GlassCard className="border-line-strong space-y-4">
        <div className="border-b border-line pb-3 overflow-x-auto">
          <div
            role="tablist"
            aria-label="Secciones de administración"
            className="inline-flex flex-nowrap rounded-xl border border-line bg-surface-soft p-0.5 gap-0.5 min-w-max"
          >
            <TabButton
              active={activeTab === "subscriptions"}
              onClick={() => {
                setActiveTab("subscriptions");
                setActiveDrilldown(null);
              }}
              icon={Users}
              label="Suscripciones"
              count={hubView.scopedSubscriptions.length}
              highlight={
                hubView.kpis.pastDueCount > 0 ||
                hubView.kpis.expiredTrialCount > 0
              }
            />
            <TabButton
              active={activeTab === "payments"}
              onClick={() => {
                setActiveTab("payments");
                setActiveDrilldown(null);
              }}
              icon={CreditCard}
              label="Cobros y Pagos"
              count={paymentsTabCount}
              highlight={pendingPaymentsAttention > 0}
            />
            <TabButton
              active={activeTab === "invoices"}
              onClick={() => {
                setActiveTab("invoices");
                setActiveDrilldown(null);
              }}
              icon={FileText}
              label="Facturas SAT"
              count={pendingFelCount}
              highlight={(pendingFelCount ?? 0) > 0}
            />
            <TabButton
              active={activeTab === "cancellations"}
              onClick={() => {
                setActiveTab("cancellations");
                setActiveDrilldown(null);
              }}
              icon={MessageCircle}
              label="Cancelaciones"
              count={
                (churnSummary?.unreviewedCount ?? 0) > 0
                  ? churnSummary!.unreviewedCount
                  : cancellationFeedback.length
              }
              highlight={(churnSummary?.unreviewedCount ?? 0) > 0}
            />
            <TabButton
              active={activeTab === "apps"}
              onClick={() => {
                setActiveTab("apps");
                setActiveDrilldown(null);
              }}
              icon={Boxes}
              label="Apps y Contratos"
              count={externalApps.length || undefined}
            />
          </div>
        </div>

        {activeTab === "subscriptions" && (
          <SaasUnifiedSubscriptionsTab
            items={hubView.scopedSubscriptions}
            selectedScope={effectiveScope}
            search={subSearch}
            onSearchChange={setSubSearch}
            filter={subFilter}
            onFilterChange={(f) => {
              setSubFilter(f);
              setActiveDrilldown(null);
            }}
            busyId={busyId}
            onOpenEditSubscriber={(uid) => setEditingSubscriberId(uid)}
            onOpenGrantPayment={(sub) => setGrantingSubscriber(sub)}
            onOpenDeleteSubscriber={(sub) => setDeletingSubscriber(sub)}
            onQuickSubscriberAction={handleQuickSubscriberAction}
            onOpenContractHistory={(c) => void openContractHistory(c)}
            onOpenEditContract={(c) => setEditingContract(c)}
            onRequestCancelContract={(c) =>
              setConfirmContractAction({ type: "cancel", contract: c })
            }
            onRequestDeleteContract={(c) => {
              setDeletePendingReceivable(true);
              setConfirmContractAction({ type: "delete", contract: c });
            }}
            onRequestRotateContractToken={(c) =>
              setConfirmContractAction({ type: "rotate", contract: c })
            }
            onRecordMaintenanceFees={handleRecordMaintenanceFees}
            onGoToPayments={() => setActiveTab("payments")}
            onGoToCancellations={() => setActiveTab("cancellations")}
          />
        )}

        {activeTab === "payments" && (
          <SaasUnifiedPaymentsTab
            payments={hubView.scopedPayments}
            pendingProofs={pendingProofs}
            unclaimedEvents={unclaimedEvents}
            subscribers={subscribers}
            liquidAccounts={liquidAccounts}
            targetAccountId={effectiveTargetAccountId}
            onTargetAccountChange={setTargetAccountId}
            selectedScope={effectiveScope}
            selectedMonth={selectedMonth}
            busyId={busyId}
            onInspectProof={(p) => setInspectingProof(p)}
            onReviewProof={handleReviewProof}
            onClaimUnclaimed={handleClaimUnclaimed}
            onInvoiceAction={handleInvoiceAction}
            onRecordMaintenanceFees={handleRecordMaintenanceFees}
          />
        )}

        {activeTab === "invoices" && (
          <SatInvoicesTab
            periodMonth={selectedMonth}
            onPeriodMonthChange={handleSelectMonth}
            onToast={onToast}
            onPendingCountChange={setPendingFelCount}
          />
        )}

        {activeTab === "cancellations" && (
          <SaasChurnFeedbackTab
            entries={cancellationFeedback}
            churnSummary={
              churnSummary ?? {
                totalResponses: cancellationFeedback.length,
                cancellationsLast30d: 0,
                unreviewedCount: 0,
                avgTenureDays: 0,
                onboardingChurnCount: 0,
                onboardingChurnPct: 0,
                winBackCandidatesCount: 0,
                reasonBreakdown: [],
              }
            }
            onExportCsv={handleExportCancellationFeedback}
            onUpdated={() => loadDashboard(selectedMonth, true)}
            onToast={onToast}
          />
        )}

        {activeTab === "apps" && (
          <MaintenanceTab
            compactConfigMode
            onToast={onToast}
            onMutated={() => {
              void loadDashboard(selectedMonth, true);
              onMutated?.();
            }}
          />
        )}
      </GlassCard>

      {/* RECEIPT PHOTO LIGHTBOX MODAL */}
      {inspectingProof && (
        <FinanceModalFrame
          title={`Boleta #${inspectingProof.reference_number}`}
          subtitle={`${inspectingProof.customer_name} (${inspectingProof.customer_email}) · ${inspectingProof.bank_name} · ${formatMoney(inspectingProof.amount_gtq, "GTQ")}`}
          onClose={() => setInspectingProof(null)}
          maxWidthClass="max-w-2xl"
          footer={
            inspectingProof.status === "pending" ? (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={busyId === inspectingProof.id}
                  onClick={() =>
                    void handleReviewProof(inspectingProof, "reject", "")
                  }
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-danger-line bg-danger-soft px-4 text-xs font-semibold text-danger-text cursor-pointer disabled:opacity-50"
                >
                  <X size={14} aria-hidden="true" />
                  Rechazar
                </button>
                <button
                  type="button"
                  disabled={busyId === inspectingProof.id}
                  onClick={() =>
                    void handleReviewProof(inspectingProof, "approve", "")
                  }
                  className="btn-primary min-h-10 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check size={14} aria-hidden="true" />
                  Confirmar pago (30 días)
                </button>
              </div>
            ) : undefined
          }
        >
          <div className="space-y-3">
            {inspectingProof.signed_receipt_url ? (
              <div className="rounded-xl border border-line bg-surface-soft/50 p-2 flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={inspectingProof.signed_receipt_url}
                  alt={`Captura completa de boleta ${inspectingProof.reference_number}`}
                  className="max-h-[65vh] w-auto rounded-lg object-contain"
                />
              </div>
            ) : (
              <p className="text-xs text-subtle">
                Este comprobante fue registrado manualmente sin imagen adjunta.
              </p>
            )}
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface-soft/45 p-3 text-xs tabular-nums">
              <div>
                <span className="block text-[11px] text-subtle">Banco / Canal</span>
                <strong className="text-ink">{inspectingProof.bank_name}</strong>
              </div>
              <div>
                <span className="block text-[11px] text-subtle">Monto</span>
                <strong className="text-success">
                  {formatMoney(inspectingProof.amount_gtq, "GTQ")}
                </strong>
              </div>
              <div>
                <span className="block text-[11px] text-subtle">Fecha</span>
                <strong className="text-ink">
                  {inspectingProof.transfer_date || "No leída"}
                </strong>
              </div>
              <div>
                <span className="block text-[11px] text-subtle">Destino</span>
                <strong className="text-ink">
                  {inspectingProof.destination_hint || "—"}
                </strong>
              </div>
            </div>
          </div>
        </FinanceModalFrame>
      )}

      {/* COLIBRÍ SUBSCRIBER EDIT MODAL */}
      {editingSubscriber && (
        <SubscriberEditModal
          subscriber={editingSubscriber}
          proofs={proofs}
          billingEvents={billingEvents}
          targetAccountId={effectiveTargetAccountId || null}
          onClose={() => setEditingSubscriberId(null)}
          onSaved={async () => {
            await loadDashboard(selectedMonth, true);
            onMutated?.();
          }}
          onToast={onToast}
          onRequestDelete={(sub) => {
            setEditingSubscriberId(null);
            setDeletingSubscriber(sub);
          }}
        />
      )}

      {/* COLIBRÍ GRANT PAYMENT MODAL */}
      {grantingSubscriber && (
        <SaasGrantPaymentModal
          subscriber={grantingSubscriber}
          liquidAccounts={liquidAccounts}
          defaultAccountId={effectiveTargetAccountId}
          onClose={() => setGrantingSubscriber(null)}
          onCompleted={async () => {
            await loadDashboard(selectedMonth, true);
            onMutated?.();
          }}
          onToast={onToast}
        />
      )}

      {/* COLIBRÍ DELETE SUBSCRIBER MODAL */}
      {deletingSubscriber && (
        <SaasDeleteSubscriberModal
          subscriber={deletingSubscriber}
          onClose={() => setDeletingSubscriber(null)}
          onDeleted={async () => {
            await loadDashboard(selectedMonth, true);
            onMutated?.();
          }}
          onToast={onToast}
        />
      )}

      {/* CONNECTED APP / CONTRACT EDIT MODAL */}
      {editingContract && (
        <MaintenanceContractModal
          contract={editingContract}
          onClose={() => setEditingContract(null)}
          onSaved={() => {
            setEditingContract(null);
            onToast("Contrato / suscripción actualizado.");
            void loadDashboard(selectedMonth, true);
            onMutated?.();
          }}
        />
      )}

      {/* CONNECTED APP / CONTRACT HISTORY MODAL */}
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
                <strong className="text-ink break-all font-mono text-[11px]">
                  {inspectingContract.provider_subscription_id || "—"}
                </strong>
              </div>
            </div>

            {loadingContractEvents ? (
              <div className="h-32 rounded-xl border border-line bg-surface-soft/50 animate-pulse" />
            ) : contractEvents.length === 0 ? (
              <p className="rounded-xl border border-line bg-surface-soft/35 p-4 text-center text-muted">
                Aún no se han recibido eventos de cobro para este cliente.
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
                        {formatGuatemalaShortDateEs(ev.processed_at || ev.created_at)}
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
                          (ev.fee_recorded ? (
                            <span className="text-success font-medium">
                              Comisiones descontadas
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busyId === `fees:${ev.id}`}
                              onClick={() =>
                                void handleRecordMaintenanceFees(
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
                          {ev.gateway_fee
                            ? `Recurrente −${formatMoney(ev.gateway_fee, "GTQ")}`
                            : ""}
                          {ev.gateway_fee && ev.fel_fee ? " · " : ""}
                          {ev.fel_fee
                            ? `FEL INFILE −${formatMoney(ev.fel_fee, "GTQ")}`
                            : ""}
                          {ev.net_amount !== null && ev.net_amount !== undefined
                            ? ` → Neto ${formatMoney(ev.net_amount, ev.currency)}`
                            : ""}
                        </p>
                      )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </FinanceModalFrame>
      )}

      {/* CONTRACT CONFIRMATION MODAL */}
      {confirmContractAction && (
        <FinanceModalFrame
          title={
            confirmContractAction.type === "rotate"
              ? "¿Rotar token del contrato?"
              : confirmContractAction.type === "delete"
                ? "¿Eliminar contrato permanentemente?"
                : "¿Cancelar suscripción?"
          }
          subtitle={`${confirmContractAction.contract.client_name} · ${confirmContractAction.contract.project_name}`}
          onClose={() => setConfirmContractAction(null)}
          maxWidthClass="max-w-md"
          footer={
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmContractAction(null)}
                className="min-h-9 rounded-xl border border-line bg-surface-soft px-3.5 text-xs font-medium text-muted hover:text-ink cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                onClick={() => void handleContractConfirmAction()}
                className={`min-h-9 rounded-xl px-3.5 text-xs font-semibold cursor-pointer ${
                  confirmContractAction.type === "rotate"
                    ? "btn-primary"
                    : "border border-danger-line bg-danger-soft text-danger-text"
                }`}
              >
                {confirmContractAction.type === "cancel"
                  ? "Sí, cancelar"
                  : confirmContractAction.type === "delete"
                    ? "Sí, eliminar"
                    : "Sí, rotar ahora"}
              </button>
            </div>
          }
        >
          <div className="space-y-3 text-xs text-muted leading-relaxed">
            <p>
              {confirmContractAction.type === "rotate"
                ? "El token anterior dejará de funcionar de inmediato hasta actualizar BOSQUE_MAINTENANCE_TOKEN en la app del cliente."
                : confirmContractAction.type === "delete"
                  ? "Se borrará este contrato. Los cobros e ingresos contables ya registrados se conservan intactos."
                  : confirmContractAction.contract.provider_subscription_id
                    ? "Se cancelará la suscripción automática en Recurrente y pasará a estado Cancelado."
                    : "El contrato pasará a estado Cancelado y ya no permitirá nuevos checkouts."}
            </p>
            {confirmContractAction.type === "delete" &&
              confirmContractAction.contract.current_receivable_id && (
                <label className="flex items-center gap-2 rounded-xl border border-line bg-surface-soft/50 px-3 py-2 text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deletePendingReceivable}
                    onChange={(e) =>
                      setDeletePendingReceivable(e.target.checked)
                    }
                    className="h-4 w-4 rounded border-line accent-primary"
                  />
                  <span>
                    También eliminar su cuenta por cobrar pendiente (si no tiene abonos).
                  </span>
                </label>
              )}
          </div>
        </FinanceModalFrame>
      )}

      {/* ONE-TIME TOKEN REVEAL MODAL */}
      {tokenReveal && (
        <FinanceModalFrame
          title="Token de contrato (se muestra una sola vez)"
          subtitle={tokenReveal.subtitle}
          onClose={() => {
            setTokenReveal(null);
            setCopiedToken(false);
          }}
          maxWidthClass="max-w-lg"
          footer={
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setTokenReveal(null);
                  setCopiedToken(false);
                }}
                className="btn-primary min-h-10 px-4 text-xs font-semibold cursor-pointer"
              >
                Ya lo guardé
              </button>
            </div>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-warning-line bg-warning-soft/35 px-3 py-2.5 text-warning flex items-start gap-2">
              <ShieldAlert size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Actualiza <code>BOSQUE_MAINTENANCE_TOKEN</code> en Vercel como variable
                solo de servidor.
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted">
                BOSQUE_MAINTENANCE_TOKEN
              </span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(tokenReveal.secret);
                    setCopiedToken(true);
                  } catch {
                    onToast("No se pudo copiar al portapapeles.");
                  }
                }}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-ink underline cursor-pointer"
              >
                {copiedToken ? (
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
              {tokenReveal.secret}
            </pre>
          </div>
        </FinanceModalFrame>
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon: Icon,
  label,
  count,
  highlight = false,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  count?: number;
  highlight?: boolean;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`min-h-9 shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
        active
          ? "bg-surface-raised text-ink border border-line"
          : "text-muted hover:text-ink"
      }`}
    >
      <Icon size={13} aria-hidden="true" />
      <span>{label}</span>
      {count !== undefined && (
        <span
          className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
            highlight
              ? "bg-warning-soft text-warning font-bold"
              : "bg-surface-soft text-muted"
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );
}
