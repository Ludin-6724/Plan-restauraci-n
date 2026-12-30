"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Download,
  FileText,
  Landmark,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Users,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import { GlassCard, PrimaryButton, TextInput } from "@/components/ui/Glass";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import {
  formatMoney,
  type FinanceAccountWithCycle,
} from "@/features/finance/types";
import { pickDefaultSaasBankAccountId } from "../utils/saas-admin-metrics";
import {
  buildCancellationFeedbackCsv,
  buildPaymentsLedgerCsv,
  buildSubscribersCsv,
} from "../utils/saas-csv";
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
import { SaasCardEventsTab } from "./SaasCardEventsTab";
import { SaasChurnFeedbackTab } from "./SaasChurnFeedbackTab";
import { SaasDeleteSubscriberModal } from "./SaasDeleteSubscriberModal";
import { SaasGrantPaymentModal } from "./SaasGrantPaymentModal";
import { SaasKpiStrip, type KpiDrilldownKey } from "./SaasKpiStrip";
import { SaasProofsTab } from "./SaasProofsTab";
import {
  SaasSubscribersTab,
  type SubscriberFilter,
} from "./SaasSubscribersTab";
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
  | "subscribers"
  | "proofs"
  | "card"
  | "cancellations"
  | "maintenance"
  | "invoices";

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

  const [proofs, setProofs] = useState<FinancePaymentProofWithCustomer[]>([]);
  const [subscribers, setSubscribers] = useState<SaasSubscriberAdminView[]>([]);
  const [billingEvents, setBillingEvents] = useState<SaasBillingEventAdminView[]>([]);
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
  const [activeTab, setActiveTab] = useState<ConsoleTab>("subscribers");
  const [initialTabChosen, setInitialTabChosen] = useState(false);
  const [pendingFelCount, setPendingFelCount] = useState<number | undefined>(
    undefined
  );

  const [subSearch, setSubSearch] = useState("");
  const [subFilter, setSubFilter] = useState<SubscriberFilter>("all");
  const [activeDrilldown, setActiveDrilldown] = useState<KpiDrilldownKey | null>(
    null
  );

  // Header menus / collapsible drawers
  const [healthExpanded, setHealthExpanded] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const [configOpen, setConfigOpen] = useState(false);

  // Modals
  const [inspectingProof, setInspectingProof] =
    useState<FinancePaymentProofWithCustomer | null>(null);
  const [editingSubscriberId, setEditingSubscriberId] = useState<string | null>(null);
  const [grantingSubscriber, setGrantingSubscriber] =
    useState<SaasSubscriberAdminView | null>(null);
  const [deletingSubscriber, setDeletingSubscriber] =
    useState<SaasSubscriberAdminView | null>(null);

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
    async (isManualRefresh = false) => {
      setLoadError(null);
      if (isManualRefresh) setRefreshing(true);
      try {
        const res = await fetch("/api/saas/admin/proofs", { cache: "no-store" });
        const body = (await res.json().catch(() => null)) as {
          proofs?: FinancePaymentProofWithCustomer[];
          subscribers?: SaasSubscriberAdminView[];
          billingEvents?: SaasBillingEventAdminView[];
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
        setCancellationFeedback(body.cancellationFeedback ?? []);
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

        if (!initialTabChosen) {
          setInitialTabChosen(true);
          const hasPending = nextProofs.some((p) => p.status === "pending");
          const hasUnclaimed = nextEvents.some((e) => e.status === "unclaimed");
          if (hasPending) {
            setActiveTab("proofs");
          } else if (hasUnclaimed) {
            setActiveTab("card");
          } else {
            setActiveTab("subscribers");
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
    [initialTabChosen]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (cancelled) return;
      await loadDashboard();
    })();
    return () => {
      cancelled = true;
    };
  }, [loadDashboard]);

  const smartDefaultAccountId = useMemo(
    () => pickDefaultSaasBankAccountId(liquidAccounts, bankDetails?.bankName),
    [liquidAccounts, bankDetails?.bankName]
  );
  const effectiveTargetAccountId = targetAccountId || smartDefaultAccountId;

  const pendingProofs = useMemo(
    () => proofs.filter((p) => p.status === "pending"),
    [proofs]
  );
  const resolvedProofs = useMemo(
    () => proofs.filter((p) => p.status !== "pending"),
    [proofs]
  );
  const unclaimedEvents = useMemo(
    () => billingEvents.filter((e) => e.status === "unclaimed"),
    [billingEvents]
  );
  const regularCardEvents = useMemo(
    () => billingEvents.filter((e) => e.status !== "unclaimed"),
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
      await loadDashboard(true);
      onMutated?.();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Error registrando comisiones."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSelectDrilldown = (key: KpiDrilldownKey) => {
    setActiveDrilldown(key);
    if (key === "mrr") {
      if ((summary?.maintenanceMrrGtq ?? 0) > summary!.activeMrrGtq) {
        setActiveTab("maintenance");
      } else {
        setActiveTab("subscribers");
        setSubFilter("active");
      }
    } else if (key === "collected") {
      setActiveTab(pendingProofs.length > 0 ? "proofs" : "card");
    } else if (key === "trial") {
      setActiveTab("subscribers");
      setSubFilter(
        (summary?.expiringSoonCount ?? 0) > 0 ? "expiring" : "trial"
      );
    } else if (key === "attention") {
      if ((summary?.maintenancePastDueCount ?? 0) > 0) {
        setActiveTab("maintenance");
      } else if (pendingProofs.length > 0) {
        setActiveTab("proofs");
      } else if (unclaimedEvents.length > 0) {
        setActiveTab("card");
      } else if ((summary?.expiredCount ?? 0) > 0) {
        setActiveTab("subscribers");
        setSubFilter("expired");
      } else if ((churnSummary?.unreviewedCount ?? 0) > 0) {
        setActiveTab("cancellations");
      } else {
        setActiveTab("subscribers");
        setSubFilter((summary?.suspendedCount ?? 0) > 0 ? "suspended" : "all");
      }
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
      await loadDashboard();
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
      await loadDashboard();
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
      await loadDashboard();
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
      await loadDashboard();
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
      await loadDashboard();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Error guardando datos."
      );
    } finally {
      setSavingBank(false);
    }
  };

  const handleExportSubscribers = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    triggerCsvDownload(
      `suscriptores-colibri-${stamp}.csv`,
      buildSubscribersCsv(subscribers)
    );
    setExportMenuOpen(false);
    onToast("CSV de suscriptores descargado.");
  };

  const handleExportPayments = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    triggerCsvDownload(
      `pagos-colibri-${stamp}.csv`,
      buildPaymentsLedgerCsv({ proofs, billingEvents })
    );
    setExportMenuOpen(false);
    onToast("CSV de pagos e ingresos descargado.");
  };

  const handleExportCancellationFeedback = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    triggerCsvDownload(
      `colibri-cancelaciones-feedback-${stamp}.csv`,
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
              void loadDashboard();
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
                {allSystemsHealthy
                  ? `Sistemas ${healthyCount}/${healthItems.length}`
                  : `Sistemas ${healthyCount}/${healthItems.length}`}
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
                className="absolute right-0 top-10 z-30 w-48 rounded-xl border border-line-strong bg-surface-raised p-1.5 shadow-xl space-y-0.5 text-xs"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportSubscribers}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink hover:bg-surface-soft cursor-pointer"
                >
                  <Users size={13} className="text-muted" aria-hidden="true" />
                  <span>Clientes (CSV)</span>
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
                  <span>Pagos e ingresos (CSV)</span>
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
            onClick={() => void loadDashboard(true)}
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

      {/* Expandable System Health Drawer (only shown on click or if degraded) */}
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
                Cuenta bancaria para transferencias (0% comisión) y precios mensuales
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

      {/* 4 Balanced, Clickable KPI Drilldown Cards */}
      {summary && (
        <SaasKpiStrip
          summary={summary}
          pendingProofsCount={pendingProofs.length}
          unclaimedEventsCount={unclaimedEvents.length}
          activeDrilldown={activeDrilldown}
          onSelectDrilldown={handleSelectDrilldown}
        />
      )}

      {/* Live Cuenta Recurrente & Receivables Quick Strip */}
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
            {(summary.totalFeesThisMonthGtq ?? 0) > 0 && (
              <span className="text-[11px] text-muted">
                Comisiones mes (Recurrente + FEL):{" "}
                <strong className="text-warning">
                  −{formatMoney(summary.totalFeesThisMonthGtq ?? 0, "GTQ")}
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

      {/* Main Console Card */}
      <GlassCard className="border-line-strong space-y-4">
        <div className="border-b border-line pb-3 overflow-x-auto">
          <div
            role="tablist"
            aria-label="Secciones de administración"
            className="inline-flex flex-nowrap rounded-xl border border-line bg-surface-soft p-0.5 gap-0.5 min-w-max"
          >
            <TabButton
              active={activeTab === "subscribers"}
              onClick={() => {
                setActiveTab("subscribers");
                setActiveDrilldown(null);
              }}
              icon={Users}
              label="Clientes"
              count={subscribers.length}
            />
            <TabButton
              active={activeTab === "proofs"}
              onClick={() => {
                setActiveTab("proofs");
                setActiveDrilldown(null);
              }}
              icon={Landmark}
              label="Boletas"
              count={pendingProofs.length}
              highlight={pendingProofs.length > 0}
            />
            <TabButton
              active={activeTab === "card"}
              onClick={() => {
                setActiveTab("card");
                setActiveDrilldown(null);
              }}
              icon={CreditCard}
              label="Tarjeta (Recurrente)"
              count={
                unclaimedEvents.length > 0
                  ? unclaimedEvents.length
                  : billingEvents.length
              }
              highlight={unclaimedEvents.length > 0}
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
              active={activeTab === "maintenance"}
              onClick={() => {
                setActiveTab("maintenance");
                setActiveDrilldown(null);
              }}
              icon={Wrench}
              label="Mantenimientos"
              count={
                (summary?.maintenanceActiveCount ?? 0) +
                (summary?.maintenanceTrialingCount ?? 0) +
                (summary?.maintenancePendingCount ?? 0) +
                (summary?.maintenancePastDueCount ?? 0) || undefined
              }
              highlight={(summary?.maintenancePastDueCount ?? 0) > 0}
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
          </div>
        </div>

        {activeTab === "subscribers" && (
          <SaasSubscribersTab
            subscribers={subscribers}
            subSearch={subSearch}
            onSubSearchChange={setSubSearch}
            subFilter={subFilter}
            onSubFilterChange={(f) => {
              setSubFilter(f);
              setActiveDrilldown(null);
            }}
            busyId={busyId}
            onOpenEdit={(uid) => setEditingSubscriberId(uid)}
            onOpenGrantPayment={(sub) => setGrantingSubscriber(sub)}
            onOpenDelete={(sub) => setDeletingSubscriber(sub)}
            onQuickAction={handleQuickSubscriberAction}
            onGoToProofs={() => setActiveTab("proofs")}
            onGoToCancellations={() => setActiveTab("cancellations")}
          />
        )}

        {activeTab === "proofs" && (
          <SaasProofsTab
            pendingProofs={pendingProofs}
            resolvedProofs={resolvedProofs}
            liquidAccounts={liquidAccounts}
            targetAccountId={effectiveTargetAccountId}
            onTargetAccountChange={setTargetAccountId}
            busyId={busyId}
            onInspectProof={(p) => setInspectingProof(p)}
            onReviewProof={handleReviewProof}
            onSaveInvoice={handleInvoiceAction}
          />
        )}

        {activeTab === "card" && (
          <SaasCardEventsTab
            unclaimedEvents={unclaimedEvents}
            regularCardEvents={regularCardEvents}
            subscribers={subscribers}
            busyId={busyId}
            onClaimUnclaimed={handleClaimUnclaimed}
            onInvoiceAction={handleInvoiceAction}
            onRecordMaintenanceFees={handleRecordMaintenanceFees}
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
            onUpdated={() => loadDashboard()}
            onToast={onToast}
          />
        )}

        {activeTab === "maintenance" && (
          <MaintenanceTab
            onToast={onToast}
            onMutated={() => {
              void loadDashboard(true);
              onMutated?.();
            }}
          />
        )}

        {activeTab === "invoices" && (
          <SatInvoicesTab
            onToast={onToast}
            onPendingCountChange={setPendingFelCount}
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
                Este comprobante fue enviado manualmente sin imagen adjunta.
              </p>
            )}
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface-soft/45 p-3 text-xs tabular-nums">
              <div>
                <span className="block text-[11px] text-subtle">Banco emisor</span>
                <strong className="text-ink">{inspectingProof.bank_name}</strong>
              </div>
              <div>
                <span className="block text-[11px] text-subtle">Monto leído</span>
                <strong className="text-success">
                  {formatMoney(inspectingProof.amount_gtq, "GTQ")}
                </strong>
              </div>
              <div>
                <span className="block text-[11px] text-subtle">
                  Fecha transferencia
                </span>
                <strong className="text-ink">
                  {inspectingProof.transfer_date || "No leída"}
                </strong>
              </div>
              <div>
                <span className="block text-[11px] text-subtle">Destino leído</span>
                <strong className="text-ink">
                  {inspectingProof.destination_hint || "—"}
                </strong>
              </div>
            </div>
          </div>
        </FinanceModalFrame>
      )}

      {/* SUBSCRIBER FULL EDIT MODAL */}
      {editingSubscriber && (
        <SubscriberEditModal
          subscriber={editingSubscriber}
          proofs={proofs}
          billingEvents={billingEvents}
          targetAccountId={effectiveTargetAccountId || null}
          onClose={() => setEditingSubscriberId(null)}
          onSaved={async () => {
            await loadDashboard();
            onMutated?.();
          }}
          onToast={onToast}
          onRequestDelete={(sub) => {
            setEditingSubscriberId(null);
            setDeletingSubscriber(sub);
          }}
        />
      )}

      {/* SAFE GRANT PAYMENT MODAL */}
      {grantingSubscriber && (
        <SaasGrantPaymentModal
          subscriber={grantingSubscriber}
          liquidAccounts={liquidAccounts}
          defaultAccountId={effectiveTargetAccountId}
          onClose={() => setGrantingSubscriber(null)}
          onCompleted={async () => {
            await loadDashboard();
            onMutated?.();
          }}
          onToast={onToast}
        />
      )}

      {/* GUARDED PERMANENT DELETION MODAL */}
      {deletingSubscriber && (
        <SaasDeleteSubscriberModal
          subscriber={deletingSubscriber}
          onClose={() => setDeletingSubscriber(null)}
          onDeleted={async () => {
            await loadDashboard();
            onMutated?.();
          }}
          onToast={onToast}
        />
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
