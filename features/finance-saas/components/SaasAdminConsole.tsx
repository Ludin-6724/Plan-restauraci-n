"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  Landmark,
  Link2,
  MessageCircle,
  PauseCircle,
  Pencil,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { GlassCard, PrimaryButton, TextInput } from "@/components/ui/Glass";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
} from "@/features/finance/types";
import { formatShortDateEs } from "../navigation";
import { buildWhatsAppRenewalUrl } from "../utils/saas-admin-metrics";
import {
  buildCancellationFeedbackCsv,
  buildPaymentsLedgerCsv,
  buildSubscribersCsv,
} from "../utils/saas-csv";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  SAAS_CANCEL_REASON_LABELS,
  type FinancePaymentProofWithCustomer,
  type SaasBankTransferDetails,
  type SaasBillingEventAdminView,
  type SaasCancelReasonCode,
  type SaasCancellationFeedbackAdminView,
  type SaasChurnSummary,
  type SaasDashboardSummary,
  type SaasSubscriberAdminView,
  type SaasSystemHealthStatus,
} from "../types";
import { SaasChurnFeedbackTab } from "./SaasChurnFeedbackTab";
import { SubscriberEditModal } from "./SubscriberEditModal";

type ConsoleTab = "subscribers" | "proofs" | "card" | "cancellations";
type SubscriberFilter =
  | "all"
  | "active"
  | "expiring"
  | "cancelling"
  | "trial"
  | "expired"
  | "card"
  | "courtesy";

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

  const [subSearch, setSubSearch] = useState("");
  const [subFilter, setSubFilter] = useState<SubscriberFilter>("all");
  const [showPastProofs, setShowPastProofs] = useState(false);
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});
  const [claimTargets, setClaimTargets] = useState<Record<string, string>>({});

  // Inline FEL attachment inside proofs/card tabs
  const [editingInvoiceKey, setEditingInvoiceKey] = useState<string | null>(null);
  const [invoiceDraft, setInvoiceDraft] = useState("");

  // Modals
  const [inspectingProof, setInspectingProof] =
    useState<FinancePaymentProofWithCustomer | null>(null);
  const [editingSubscriberId, setEditingSubscriberId] = useState<string | null>(null);

  // Collapsible bank & pricing config
  const [configOpen, setConfigOpen] = useState(false);
  const [bankName, setBankName] = useState("");
  const [accountType, setAccountType] = useState("Monetaria");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [founderPrice, setFounderPrice] = useState(
    String(DEFAULT_FOUNDER_PRICE_GTQ)
  );
  const [cardPrice, setCardPrice] = useState("");
  const [savingBank, setSavingBank] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoadError(null);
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
          body?.error || `Error cargando consola de suscriptores (HTTP ${res.status}).`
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
    }
  }, [initialTabChosen]);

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

  const effectiveTargetAccountId = targetAccountId || liquidAccounts[0]?.id || null;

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

  const filteredSubscribers = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return subscribers.filter((s) => {
      if (subFilter === "active" && s.effective_tier !== "paid") return false;
      if (subFilter === "expiring" && !s.expiring_soon) return false;
      if (
        subFilter === "cancelling" &&
        !(!s.auto_renew && Boolean(s.cancel_at_period_end) && s.effective_tier === "paid")
      ) {
        return false;
      }
      if (
        subFilter === "trial" &&
        s.effective_tier !== "trial" &&
        s.effective_tier !== "provisional"
      ) {
        return false;
      }
      if (subFilter === "expired" && s.effective_tier !== "expired") return false;
      if (subFilter === "card" && !s.auto_renew) return false;
      if (
        subFilter === "courtesy" &&
        !(Number(s.price_gtq) === 0 || s.last_payment_method === "courtesy")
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
  }, [subscribers, subFilter, subSearch]);

  const handleReview = async (
    proof: FinancePaymentProofWithCustomer,
    decision: "approve" | "reject"
  ) => {
    setBusyId(proof.id);
    setActionError(null);
    try {
      const res = await fetch(`/api/saas/admin/proofs/${proof.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          toAccountId: decision === "approve" ? effectiveTargetAccountId : null,
          notes:
            decision === "reject" ? (rejectNotes[proof.id] ?? "").trim() : undefined,
        }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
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
      setActionError(err instanceof Error ? err.message : "Error revisando boleta.");
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickSubscriberAction = async (
    sub: SaasSubscriberAdminView,
    action: "grant_days" | "extend_trial" | "suspend" | "reactivate",
    opts?: { days?: number; recordIncome?: boolean }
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
          recordIncome: opts?.recordIncome,
          toAccountId: opts?.recordIncome ? effectiveTargetAccountId : null,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        recordedIncomeAmountGtq?: number | null;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo actualizar el suscriptor.");
      }
      if (action === "grant_days") {
        const inc = body?.recordedIncomeAmountGtq;
        onToast(
          inc
            ? `${sub.customer_name || sub.customer_email}: +${opts?.days ?? 30} días activados e ingreso Q${inc.toFixed(2)} registrado.`
            : `${sub.customer_name || sub.customer_email}: +${opts?.days ?? 30} días activados.`
        );
      } else if (action === "extend_trial") {
        onToast(
          `${sub.customer_name || sub.customer_email}: prueba extendida +${opts?.days ?? 7} días.`
        );
      } else if (action === "suspend") {
        onToast(`${sub.customer_name || sub.customer_email}: acceso de IA pausado.`);
      } else {
        onToast(`${sub.customer_name || sub.customer_email}: acceso reactivado.`);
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

  const handleClaimUnclaimed = async (event: SaasBillingEventAdminView) => {
    const targetUserId = claimTargets[event.id];
    if (!targetUserId) {
      setActionError("Selecciona primero el cliente al que pertenece este pago.");
      return;
    }
    setBusyId(`claim:${event.id}`);
    setActionError(null);
    try {
      const res = await fetch(`/api/saas/admin/billing-events/${event.id}/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUserId,
          toAccountId: effectiveTargetAccountId,
        }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo vincular el pago.");
      }
      onToast("Pago con tarjeta vinculado y 30 días activados correctamente.");
      await loadDashboard();
      onMutated?.();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Error vinculando pago sin reclamar."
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
      setEditingInvoiceKey(null);
      setInvoiceDraft("");
      onToast(
        params.syncFromRecurrente
          ? "Factura FEL sincronizada desde Recurrente."
          : body?.taxInvoiceUrl
            ? "Enlace de factura FEL guardado y visible para el cliente."
            : "Enlace de factura eliminado."
      );
      await loadDashboard();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Error con factura FEL.");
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
        throw new Error(body?.error || "No se pudieron guardar los datos de cobro.");
      }
      setBankDetails(body.bankDetails);
      setConfigOpen(false);
      onToast("Configuración de cobros SaaS guardada.");
      await loadDashboard();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Error guardando datos.");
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
    onToast("CSV de suscriptores descargado.");
  };

  const handleExportPayments = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    triggerCsvDownload(
      `pagos-colibri-${stamp}.csv`,
      buildPaymentsLedgerCsv({ proofs, billingEvents })
    );
    onToast("CSV de pagos e ingresos descargado.");
  };

  // Explicit Loading Skeleton (never silent `return null`)
  if (loading) {
    return (
      <div className="space-y-4 pb-8" aria-busy="true" aria-label="Cargando panel de suscriptores">
        <div className="h-14 rounded-2xl border border-line bg-surface-raised animate-pulse" />
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-20 rounded-xl border border-line bg-surface-raised animate-pulse"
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
          <AlertTriangle size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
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

  const totalAlerts =
    pendingProofs.length + unclaimedEvents.length + (summary?.expiredCount ?? 0);

  return (
    <div className="space-y-4 pb-8">
      {/* Top Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-ink flex items-center gap-2">
              <ShieldCheck
                size={20}
                className="text-primary-bright shrink-0"
                aria-hidden="true"
              />
              <span>Suscriptores · Colibrí Finanzas</span>
            </h1>
          </div>
          <p className="text-xs text-muted">
            Control de clientes, cobros con tarjeta Recurrente, boletas de transferencia y facturas FEL.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadDashboard()}
            title="Actualizar datos"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-medium text-muted hover:text-ink hover:border-line-strong transition cursor-pointer"
          >
            <RefreshCw size={13} aria-hidden="true" />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={handleExportSubscribers}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong transition cursor-pointer"
          >
            <Download size={13} aria-hidden="true" />
            <span>Clientes CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportPayments}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong transition cursor-pointer"
          >
            <Download size={13} aria-hidden="true" />
            <span>Pagos CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setConfigOpen((v) => !v)}
            aria-expanded={configOpen}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 text-xs font-semibold text-ink hover:border-line-strong transition cursor-pointer"
          >
            <Landmark size={13} className="text-primary-bright" aria-hidden="true" />
            <span>{bankDetails?.isConfigured ? "Configurar cobros" : "Configurar banco"}</span>
            <ChevronDown
              size={13}
              className={`transition-transform ${configOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* System Health Diagnostics Strip */}
      {health && (
        <div
          aria-label="Diagnóstico de pasarela y notificaciones"
          className="flex flex-wrap items-center gap-2 text-[11px]"
        >
          <HealthBadge
            ok={health.recurrenteConfigured}
            label="Recurrente API"
          />
          <HealthBadge
            ok={health.webhookConfigured}
            label="Webhook Svix"
          />
          <HealthBadge
            ok={health.bankConfigured}
            label="Banco transferencia"
          />
          <HealthBadge
            ok={health.smtpConfigured}
            label="Correo SMTP"
          />
          <HealthBadge
            ok={health.webPushConfigured}
            label="Alertas Push"
          />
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

      {/* 6 Actionable KPI Cards */}
      {summary && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 tabular-nums">
          <KpiChip
            label="MRR activo"
            value={formatMoney(summary.activeMrrGtq, "GTQ")}
            sub={`${summary.activePaidCount} activos`}
            tone="success"
          />
          <KpiChip
            label="Cobrado este mes"
            value={formatMoney(summary.collectedThisMonthGtq, "GTQ")}
            sub="tarjeta + transferencias"
          />
          <KpiChip
            label="Activos al día"
            value={String(summary.activePaidCount)}
            sub={
              summary.autoRenewCardCount > 0
                ? `${summary.autoRenewCardCount} auto-tarjeta`
                : "manual / boleta"
            }
          />
          <KpiChip
            label="Por vencer (≤3d)"
            value={String(summary.expiringSoonCount)}
            tone={summary.expiringSoonCount > 0 ? "warning" : "neutral"}
          />
          <KpiChip
            label="En prueba"
            value={String(summary.trialingCount + summary.provisionalCount)}
            sub={
              summary.provisionalCount > 0
                ? `${summary.provisionalCount} pase 48h`
                : "14 días gratis"
            }
          />
          <KpiChip
            label="Alertas / Vencidos"
            value={String(totalAlerts)}
            sub={
              unclaimedEvents.length > 0
                ? `${unclaimedEvents.length} sin reclamar`
                : `${summary.expiredCount} vencidos`
            }
            tone={
              pendingProofs.length > 0 || unclaimedEvents.length > 0
                ? "warning"
                : summary.expiredCount > 0
                  ? "danger"
                  : "neutral"
            }
          />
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
        {/* Section Switcher + Target Liquid Account */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line pb-3">
          <div
            role="tablist"
            aria-label="Secciones de administración"
            className="inline-flex flex-wrap rounded-xl border border-line bg-surface-soft p-0.5 gap-0.5"
          >
            <TabButton
              active={activeTab === "subscribers"}
              onClick={() => setActiveTab("subscribers")}
              icon={Users}
              label="Clientes"
              count={subscribers.length}
            />
            <TabButton
              active={activeTab === "proofs"}
              onClick={() => setActiveTab("proofs")}
              icon={Landmark}
              label="Boletas"
              count={pendingProofs.length}
              highlight={pendingProofs.length > 0}
            />
            <TabButton
              active={activeTab === "card"}
              onClick={() => setActiveTab("card")}
              icon={CreditCard}
              label="Tarjeta (Recurrente)"
              count={unclaimedEvents.length > 0 ? unclaimedEvents.length : billingEvents.length}
              highlight={unclaimedEvents.length > 0}
            />
            <TabButton
              active={activeTab === "cancellations"}
              onClick={() => setActiveTab("cancellations")}
              icon={MessageCircle}
              label="Cancelaciones"
              count={
                (churnSummary?.unreviewedCount ?? 0) > 0
                  ? churnSummary!.unreviewedCount
                  : cancellationFeedback.length
              }
              highlight={(churnSummary?.unreviewedCount ?? 0) > 0}
            />
          </div>

          {liquidAccounts.length > 0 && (
            <label className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>Acreditar ingresos en:</span>
              <select
                value={targetAccountId || liquidAccounts[0]?.id || ""}
                onChange={(e) => setTargetAccountId(e.target.value)}
                className="input-field !w-auto min-h-9 !py-1 text-xs"
              >
                {liquidAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {formatAccountDisplayName(acc)} ({acc.currency})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* TAB 1: SUBSCRIBER DIRECTORY */}
        {activeTab === "subscribers" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search
                  size={13}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
                />
                <input
                  type="search"
                  value={subSearch}
                  onChange={(e) => setSubSearch(e.target.value)}
                  placeholder="Buscar por nombre, correo o nota interna…"
                  className="input-field min-h-9 w-full !pl-8 !py-1.5 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: "all", label: "Todos" },
                    { id: "active", label: "Activos" },
                    { id: "expiring", label: "Por vencer" },
                    { id: "cancelling", label: "Canceló auto" },
                    { id: "trial", label: "Prueba" },
                    { id: "expired", label: "Vencidos" },
                    { id: "card", label: "Tarjeta auto" },
                    { id: "courtesy", label: "Cortesía" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSubFilter(f.id)}
                    className={`min-h-8 rounded-lg border px-2.5 text-[11px] font-medium transition cursor-pointer ${
                      subFilter === f.id
                        ? "border-primary bg-primary/14 text-primary-bright font-semibold"
                        : "border-line bg-surface-soft text-muted hover:text-ink"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredSubscribers.length === 0 ? (
              <p className="text-xs text-subtle py-3">
                No hay clientes que coincidan con este filtro.
              </p>
            ) : (
              <ul className="space-y-2">
                {filteredSubscribers.map((sub) => {
                  const busy = busyId === `sub:${sub.user_id}`;
                  const isSuspended = sub.plan_code === "suspended";
                  const isCourtesy =
                    Number(sub.price_gtq) === 0 ||
                    sub.last_payment_method === "courtesy";

                  const tierBadge = isSuspended
                    ? {
                        label: "Suspendido",
                        cls: "border-danger-line bg-danger-soft text-danger-text",
                      }
                    : sub.effective_tier === "paid"
                      ? {
                          label: `Activo · ${sub.days_remaining}d`,
                          cls: sub.expiring_soon
                            ? "border-warning-line bg-warning-soft text-warning"
                            : "border-success-line bg-success-soft text-success",
                        }
                      : sub.effective_tier === "provisional"
                        ? {
                            label: `Pase 48h · ${sub.hours_remaining}h`,
                            cls: "border-warning-line bg-warning-soft text-warning",
                          }
                        : sub.effective_tier === "trial"
                          ? {
                              label: `Prueba · ${sub.days_remaining}d`,
                              cls: sub.expiring_soon
                                ? "border-warning-line bg-warning-soft text-warning"
                                : "border-line bg-surface-soft text-ink",
                            }
                          : {
                              label: "Vencido",
                              cls: "border-danger-line bg-danger-soft text-danger-text",
                            };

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
                      className="rounded-xl border border-line bg-surface-soft/45 p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2.5">
                        <div className="min-w-0 space-y-0.5 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-sm font-semibold text-ink truncate">
                              {sub.customer_name || "Sin nombre"}
                            </p>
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
                                  onClick={() => setActiveTab("cancellations")}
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
                            {isCourtesy && (
                              <span className="rounded-full border border-line bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-muted">
                                Cortesía
                              </span>
                            )}
                            {sub.pending_proofs_count > 0 && (
                              <button
                                type="button"
                                onClick={() => setActiveTab("proofs")}
                                className="rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-bold text-warning cursor-pointer"
                              >
                                {sub.pending_proofs_count} boleta pendiente
                              </button>
                            )}
                          </div>
                          <p className="text-xs text-muted truncate">
                            {sub.customer_email || "Sin correo"}
                          </p>
                          <p className="text-[11px] text-subtle tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                            <span>Tarifa: {formatMoney(sub.price_gtq, "GTQ")}/mes</span>
                            {sub.access_until && (
                              <span>Vence: {formatShortDateEs(sub.access_until)}</span>
                            )}
                            <span>
                              IA mes: {sub.monthly_usage.chatUsed}/{sub.monthly_chat_limit}{" "}
                              chat · {sub.monthly_usage.ocrUsed}/{sub.monthly_ocr_limit} OCR
                            </span>
                            {sub.approved_proofs_count > 0 && (
                              <span>
                                {sub.approved_proofs_count}{" "}
                                {sub.approved_proofs_count === 1
                                  ? "pago confirmado"
                                  : "pagos confirmados"}
                              </span>
                            )}
                          </p>
                          {sub.admin_notes && (
                            <p className="text-[11px] text-muted italic pt-0.5">
                              Nota: {sub.admin_notes}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleQuickSubscriberAction(sub, "grant_days", {
                                days: 30,
                                recordIncome: true,
                              })
                            }
                            title="Activa o extiende 30 días y registra el ingreso en tu cuenta líquida"
                            className="btn-primary min-h-9 !py-1 !px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Check size={12} aria-hidden="true" />
                            <span>+30d + ingreso</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setEditingSubscriberId(sub.user_id)}
                            className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-line bg-surface-raised px-2.5 text-[11px] font-medium text-ink hover:border-line-strong transition cursor-pointer"
                          >
                            <Pencil size={12} aria-hidden="true" />
                            <span>Editar</span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleQuickSubscriberAction(sub, "extend_trial", {
                                days: 7,
                              })
                            }
                            title="Extender prueba gratuita 7 días"
                            className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-line bg-surface-raised px-2.5 text-[11px] font-medium text-ink hover:border-line-strong transition cursor-pointer disabled:opacity-50"
                          >
                            <CalendarPlus size={12} aria-hidden="true" />
                            <span>+7d</span>
                          </button>

                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Enviar recordatorio amable por WhatsApp"
                            className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-line bg-surface-raised px-2.5 text-[11px] font-medium text-ink hover:border-line-strong transition"
                          >
                            <MessageCircle size={12} aria-hidden="true" />
                            <span>WhatsApp</span>
                          </a>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleQuickSubscriberAction(
                                sub,
                                isSuspended ? "reactivate" : "suspend"
                              )
                            }
                            title={
                              isSuspended
                                ? "Reactivar acceso de IA"
                                : "Pausar acceso de IA"
                            }
                            className={`inline-flex min-h-9 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-medium transition cursor-pointer disabled:opacity-50 ${
                              isSuspended
                                ? "border-success-line bg-success-soft text-success"
                                : "border-danger-line bg-danger-soft text-danger-text"
                            }`}
                          >
                            {isSuspended ? (
                              <PlayCircle size={12} aria-hidden="true" />
                            ) : (
                              <PauseCircle size={12} aria-hidden="true" />
                            )}
                            <span>{isSuspended ? "Reactivar" : "Pausar"}</span>
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* TAB 2: BANK TRANSFER PROOFS */}
        {activeTab === "proofs" && (
          <div className="space-y-3">
            {pendingProofs.length === 0 ? (
              <p className="text-xs text-subtle py-2">
                Sin boletas de transferencia pendientes. Cuando un cliente suba su captura,
                aparecerá aquí con foto para verificar y te avisaremos por correo y Push.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {pendingProofs.map((proof) => {
                  const busy = busyId === proof.id;
                  return (
                    <li
                      key={proof.id}
                      className="rounded-xl border border-warning-line/70 bg-warning-soft/20 p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          {proof.signed_receipt_url ? (
                            <button
                              type="button"
                              onClick={() => setInspectingProof(proof)}
                              aria-label={`Ampliar captura de boleta ${proof.reference_number}`}
                              className="group relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-line bg-surface-raised cursor-pointer"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={proof.signed_receipt_url}
                                alt={`Comprobante ${proof.reference_number}`}
                                className="h-full w-full object-cover group-hover:scale-105 transition"
                              />
                              <span className="absolute inset-x-0 bottom-0 bg-canvas/85 py-0.5 text-[9px] font-semibold text-ink text-center">
                                Ver foto
                              </span>
                            </button>
                          ) : (
                            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-line bg-surface-soft text-[10px] text-subtle text-center px-1">
                              Sin foto
                            </div>
                          )}

                          <div className="min-w-0 space-y-0.5">
                            <p className="text-sm font-semibold text-ink truncate">
                              {proof.customer_name}{" "}
                              <span className="text-xs font-normal text-muted">
                                ({proof.customer_email})
                              </span>
                            </p>
                            <p className="text-xs text-muted">
                              {proof.bank_name} · Boleta{" "}
                              <strong className="font-mono text-ink">
                                #{proof.reference_number}
                              </strong>
                              {proof.transfer_date ? ` · ${proof.transfer_date}` : ""}
                            </p>
                            {proof.destination_hint && (
                              <p className="text-[11px] text-subtle">
                                Destino leído: {proof.destination_hint}
                              </p>
                            )}
                            {proof.ocr_summary && (
                              <p className="text-[11px] text-subtle">
                                {proof.ocr_summary}
                              </p>
                            )}
                            {proof.notes && (
                              <p className="text-[11px] text-muted">
                                Nota cliente: «{proof.notes}»
                              </p>
                            )}
                            {proof.amount_mismatch && (
                              <p className="inline-flex items-center gap-1 rounded-md border border-danger-line bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger-text">
                                <AlertTriangle size={11} aria-hidden="true" />
                                Monto menor al plan esperado (
                                {formatMoney(
                                  proof.expected_price_gtq ?? DEFAULT_FOUNDER_PRICE_GTQ,
                                  "GTQ"
                                )}
                                )
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0 space-y-1">
                          <p className="text-base font-bold text-success tabular-nums">
                            {formatMoney(proof.amount_gtq, "GTQ")}
                          </p>
                          <p className="text-[10px] text-subtle">
                            OCR: {proof.ocr_confidence}
                          </p>
                          {proof.signed_receipt_url && (
                            <button
                              type="button"
                              onClick={() => setInspectingProof(proof)}
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-ink hover:border-line-strong transition cursor-pointer"
                            >
                              <Eye size={11} aria-hidden="true" />
                              Inspeccionar
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
                        <input
                          type="text"
                          value={rejectNotes[proof.id] ?? ""}
                          onChange={(e) =>
                            setRejectNotes((prev) => ({
                              ...prev,
                              [proof.id]: e.target.value,
                            }))
                          }
                          placeholder="Motivo opcional si rechazas (ej. captura cortada o monto incompleto)…"
                          className="input-field !py-1.5 text-xs flex-1 min-w-[200px]"
                        />
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReview(proof, "reject")}
                            className="inline-flex min-h-10 sm:min-h-9 items-center gap-1 rounded-xl border border-danger-line bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger-text hover:opacity-90 transition cursor-pointer disabled:opacity-50"
                          >
                            <X size={13} aria-hidden="true" />
                            Rechazar
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReview(proof, "approve")}
                            className="btn-primary min-h-10 sm:min-h-9 !py-1.5 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Check size={13} aria-hidden="true" />
                            {busy ? "Confirmando…" : "Confirmar pago (30d)"}
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Reviewed proofs history with FEL link attachment */}
            {resolvedProofs.length > 0 && (
              <div className="border-t border-line pt-2">
                <button
                  type="button"
                  aria-expanded={showPastProofs}
                  onClick={() => setShowPastProofs((v) => !v)}
                  className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-muted hover:text-ink cursor-pointer"
                >
                  <ChevronDown
                    size={13}
                    className={`transition-transform ${showPastProofs ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                  <span>
                    Historial de boletas revisadas ({resolvedProofs.length})
                  </span>
                </button>

                {showPastProofs && (
                  <ul className="mt-2 space-y-2">
                    {resolvedProofs.slice(0, 20).map((p) => {
                      const invKey = `transfer:${p.id}`;
                      const isEditingInv = editingInvoiceKey === invKey;
                      const invBusy = busyId === `inv:transfer:${p.id}`;
                      return (
                        <li
                          key={p.id}
                          className="rounded-lg border border-line bg-surface-soft/40 px-3 py-2 space-y-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-semibold text-ink">
                                {p.customer_name}
                              </span>{" "}
                              <span className="text-muted">
                                · {p.bank_name} #{p.reference_number} ·{" "}
                                {formatShortDateEs(p.created_at)}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0 tabular-nums">
                              <span className="font-semibold text-ink">
                                {formatMoney(p.amount_gtq, "GTQ")}
                              </span>
                              {p.signed_receipt_url && (
                                <button
                                  type="button"
                                  onClick={() => setInspectingProof(p)}
                                  className="text-[11px] font-medium text-primary-bright hover:underline cursor-pointer"
                                >
                                  Foto
                                </button>
                              )}
                              {p.tax_invoice_url && (
                                <a
                                  href={p.tax_invoice_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-success hover:underline"
                                >
                                  <ExternalLink size={11} aria-hidden="true" />
                                  FEL
                                </a>
                              )}
                              {p.status === "approved" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isEditingInv) {
                                      setEditingInvoiceKey(null);
                                      setInvoiceDraft("");
                                    } else {
                                      setEditingInvoiceKey(invKey);
                                      setInvoiceDraft(p.tax_invoice_url || "");
                                    }
                                  }}
                                  className="text-[11px] text-muted hover:text-ink underline cursor-pointer"
                                >
                                  {p.tax_invoice_url ? "Editar FEL" : "Adjuntar FEL"}
                                </button>
                              )}
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                  p.status === "approved"
                                    ? "border-success-line bg-success-soft text-success"
                                    : "border-danger-line bg-danger-soft text-danger-text"
                                }`}
                              >
                                {p.status === "approved" ? "Confirmada" : "Rechazada"}
                              </span>
                            </div>
                          </div>

                          {isEditingInv && (
                            <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-line">
                              <input
                                type="url"
                                value={invoiceDraft}
                                onChange={(e) => setInvoiceDraft(e.target.value)}
                                placeholder="https://… enlace PDF de factura FEL"
                                className="input-field flex-1 min-w-[200px] !py-1.5 text-xs"
                              />
                              <button
                                type="button"
                                disabled={invBusy}
                                onClick={() =>
                                  void handleInvoiceAction({
                                    source: "transfer",
                                    recordId: p.id,
                                    taxInvoiceUrl: invoiceDraft.trim(),
                                  })
                                }
                                className="btn-primary min-h-8 px-3 text-xs cursor-pointer disabled:opacity-50"
                              >
                                {invBusy ? "Guardando…" : "Guardar"}
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: RECURRENTE CARD PAYMENTS + UNCLAIMED QUEUE */}
        {activeTab === "card" && (
          <div className="space-y-4">
            {/* Unclaimed Pre-Signup Card Payments */}
            {unclaimedEvents.length > 0 && (
              <section className="rounded-xl border border-warning-line bg-warning-soft/25 p-3.5 space-y-3">
                <div className="space-y-0.5">
                  <h3 className="text-xs font-semibold text-warning flex items-center gap-1.5">
                    <AlertTriangle size={14} aria-hidden="true" />
                    <span>
                      Pagos con tarjeta sin cuenta vinculada ({unclaimedEvents.length})
                    </span>
                  </h3>
                  <p className="text-[11px] text-muted">
                    Estos pagos llegaron desde el link directo antes de que el cliente
                    creara su cuenta (o con otro correo). Si entra con el mismo correo se
                    activan solos; si usó otro correo, vincúlalo aquí en 1 clic.
                  </p>
                </div>

                <ul className="space-y-2">
                  {unclaimedEvents.map((ev) => {
                    const busy = busyId === `claim:${ev.id}`;
                    return (
                      <li
                        key={ev.id}
                        className="rounded-xl border border-line bg-surface-raised p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-semibold text-ink">
                            {ev.customer_email || "Correo no reportado"} ·{" "}
                            <span className="text-success tabular-nums">
                              {formatMoney(ev.amount_gtq ?? DEFAULT_FOUNDER_PRICE_GTQ, "GTQ")}
                            </span>
                          </p>
                          <p className="text-[11px] text-subtle font-mono">
                            {formatShortDateEs(ev.created_at)} · {ev.provider_event_id}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label="Seleccionar cliente para vincular pago"
                            value={claimTargets[ev.id] ?? ""}
                            onChange={(e) =>
                              setClaimTargets((prev) => ({
                                ...prev,
                                [ev.id]: e.target.value,
                              }))
                            }
                            className="input-field !w-auto min-h-9 !py-1 text-xs max-w-[220px]"
                          >
                            <option value="">Elegir cliente…</option>
                            {subscribers.map((s) => (
                              <option key={s.user_id} value={s.user_id}>
                                {s.customer_name || s.customer_email} ({s.customer_email})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={busy || !claimTargets[ev.id]}
                            onClick={() => void handleClaimUnclaimed(ev)}
                            className="btn-primary min-h-9 px-3 text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {busy ? "Vinculando…" : "Asignar y activar 30d"}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Recurrente Audit Ledger */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-ink">
                Historial de eventos Recurrente ({regularCardEvents.length})
              </h3>

              {regularCardEvents.length === 0 ? (
                <p className="text-xs text-subtle py-2">
                  Aún no hay cobros con tarjeta registrados por Recurrente. En cuanto un
                  cliente pague desde «Mi Plan» o el link directo, aparecerá aquí con su
                  recibo y estado de factura FEL.
                </p>
              ) : (
                <ul className="space-y-2">
                  {regularCardEvents.map((ev) => {
                    const invKey = `card:${ev.id}`;
                    const isEditingInv = editingInvoiceKey === invKey;
                    const invBusy = busyId === `inv:card:${ev.id}`;
                    const isSuccess =
                      (ev.status === "processed" || ev.status === "claimed") &&
                      (ev.event_type.includes("succeeded") ||
                        ev.event_type === "checkout.completed");
                    const isFailed =
                      ev.status === "failed" || ev.event_type.includes("failed");

                    return (
                      <li
                        key={ev.id}
                        className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-ink truncate">
                                {ev.customer_name || ev.customer_email || "Sin cliente"}
                              </span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                  isSuccess
                                    ? "border-success-line bg-success-soft text-success"
                                    : isFailed
                                      ? "border-danger-line bg-danger-soft text-danger-text"
                                      : "border-line bg-surface-raised text-muted"
                                }`}
                              >
                                {ev.event_type}
                              </span>
                              {ev.receipt_number && (
                                <span className="font-mono text-[10px] text-subtle">
                                  #{ev.receipt_number}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-subtle tabular-nums">
                              {formatShortDateEs(ev.created_at)}
                              {ev.customer_email ? ` · ${ev.customer_email}` : ""}
                              {ev.error_message ? ` · ${ev.error_message}` : ""}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0 tabular-nums">
                            {ev.amount_gtq !== null && (
                              <span className="font-semibold text-ink">
                                {formatMoney(ev.amount_gtq, "GTQ")}
                              </span>
                            )}
                            {ev.tax_invoice_url && (
                              <a
                                href={ev.tax_invoice_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-success-line bg-success-soft px-2 text-[11px] font-semibold text-success"
                              >
                                <ExternalLink size={11} aria-hidden="true" />
                                <span>FEL PDF</span>
                              </a>
                            )}
                            {isSuccess && !ev.tax_invoice_url && (
                              <button
                                type="button"
                                disabled={invBusy}
                                onClick={() =>
                                  void handleInvoiceAction({
                                    source: "card",
                                    recordId: ev.id,
                                    syncFromRecurrente: true,
                                  })
                                }
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-ink hover:border-line-strong cursor-pointer disabled:opacity-50"
                              >
                                <RefreshCw
                                  size={11}
                                  className={invBusy ? "animate-spin" : ""}
                                  aria-hidden="true"
                                />
                                <span>Sincronizar FEL</span>
                              </button>
                            )}
                            {isSuccess && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditingInv) {
                                    setEditingInvoiceKey(null);
                                    setInvoiceDraft("");
                                  } else {
                                    setEditingInvoiceKey(invKey);
                                    setInvoiceDraft(ev.tax_invoice_url || "");
                                  }
                                }}
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-muted hover:text-ink cursor-pointer"
                              >
                                <Link2 size={11} aria-hidden="true" />
                                <span>{ev.tax_invoice_url ? "Editar FEL" : "Adjuntar FEL"}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditingInv && (
                          <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-line">
                            <input
                              type="url"
                              value={invoiceDraft}
                              onChange={(e) => setInvoiceDraft(e.target.value)}
                              placeholder="https://… enlace PDF de factura FEL"
                              className="input-field flex-1 min-w-[200px] !py-1.5 text-xs"
                            />
                            <button
                              type="button"
                              disabled={invBusy}
                              onClick={() =>
                                void handleInvoiceAction({
                                  source: "card",
                                  recordId: ev.id,
                                  taxInvoiceUrl: invoiceDraft.trim(),
                                })
                              }
                              className="btn-primary min-h-8 px-3 text-xs cursor-pointer disabled:opacity-50"
                            >
                              {invBusy ? "Guardando…" : "Guardar"}
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: CANCELLATIONS & CHURN LEARNING FEEDBACK */}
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
            onExportCsv={() => {
              const csv = buildCancellationFeedbackCsv(cancellationFeedback);
              triggerCsvDownload(
                `colibri-cancelaciones-feedback-${new Date().toISOString().slice(0, 10)}.csv`,
                csv
              );
              onToast("Feedback de cancelaciones exportado a CSV.");
            }}
            onUpdated={loadDashboard}
            onToast={onToast}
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
                  onClick={() => void handleReview(inspectingProof, "reject")}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-danger-line bg-danger-soft px-4 text-xs font-semibold text-danger-text cursor-pointer disabled:opacity-50"
                >
                  <X size={14} aria-hidden="true" />
                  Rechazar
                </button>
                <button
                  type="button"
                  disabled={busyId === inspectingProof.id}
                  onClick={() => void handleReview(inspectingProof, "approve")}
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
                <span className="block text-[11px] text-subtle">Fecha transferencia</span>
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
          targetAccountId={effectiveTargetAccountId}
          onClose={() => setEditingSubscriberId(null)}
          onSaved={async () => {
            await loadDashboard();
            onMutated?.();
          }}
          onToast={onToast}
        />
      )}
    </div>
  );
}

function HealthBadge({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium ${
        ok
          ? "border-success-line bg-success-soft text-success"
          : "border-line bg-surface-soft text-muted"
      }`}
    >
      <CheckCircle2 size={11} aria-hidden="true" />
      <span>{label}</span>
    </span>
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
  count: number;
  highlight?: boolean;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
        active
          ? "bg-surface-raised text-ink border border-line"
          : "text-muted hover:text-ink"
      }`}
    >
      <Icon size={13} aria-hidden="true" />
      <span>{label}</span>
      <span
        className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
          highlight
            ? "bg-warning-soft text-warning font-bold"
            : "bg-surface-soft text-muted"
        }`}
      >
        {count}
      </span>
    </button>
  );
}

function KpiChip({
  label,
  value,
  sub,
  tone = "neutral",
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "neutral" | "success" | "warning" | "danger";
}) {
  const valueTone =
    tone === "success"
      ? "text-success"
      : tone === "warning"
        ? "text-warning"
        : tone === "danger"
          ? "text-danger-text"
          : "text-ink";
  return (
    <div className="rounded-xl border border-line bg-surface-raised px-3 py-2.5 space-y-0.5">
      <p className="text-[11px] text-subtle truncate">{label}</p>
      <p className={`text-base font-bold truncate ${valueTone}`}>{value}</p>
      {sub && <p className="text-[10px] text-subtle truncate">{sub}</p>}
    </div>
  );
}
