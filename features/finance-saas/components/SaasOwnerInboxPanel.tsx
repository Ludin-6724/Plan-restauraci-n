"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  ChevronDown,
  CreditCard,
  Eye,
  Landmark,
  MessageCircle,
  PauseCircle,
  PlayCircle,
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
  DEFAULT_FOUNDER_PRICE_GTQ,
  type FinancePaymentProofWithCustomer,
  type SaasBankTransferDetails,
  type SaasDashboardSummary,
  type SaasSubscriberAdminView,
} from "../types";

type ConsoleTab = "proofs" | "subscribers";
type SubscriberFilter =
  | "all"
  | "active"
  | "expiring"
  | "trial"
  | "expired"
  | "card";

export function SaasOwnerInboxPanel({
  liquidAccounts,
  onMutated,
  onToast,
}: {
  liquidAccounts: FinanceAccountWithCycle[];
  onMutated: () => void;
  onToast: (msg: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [proofs, setProofs] = useState<FinancePaymentProofWithCustomer[]>([]);
  const [subscribers, setSubscribers] = useState<SaasSubscriberAdminView[]>([]);
  const [summary, setSummary] = useState<SaasDashboardSummary | null>(null);
  const [bankDetails, setBankDetails] = useState<SaasBankTransferDetails | null>(
    null
  );
  const [targetAccountId, setTargetAccountId] = useState<string>(
    liquidAccounts[0]?.id ?? ""
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ConsoleTab>("proofs");
  const [subSearch, setSubSearch] = useState("");
  const [subFilter, setSubFilter] = useState<SubscriberFilter>("all");
  const [showPastProofs, setShowPastProofs] = useState(false);
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});
  const [inspectingProof, setInspectingProof] =
    useState<FinancePaymentProofWithCustomer | null>(null);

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
    try {
      const res = await fetch("/api/saas/admin/proofs", { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as {
        proofs?: FinancePaymentProofWithCustomer[];
        subscribers?: SaasSubscriberAdminView[];
        summary?: SaasDashboardSummary;
        bankDetails?: SaasBankTransferDetails;
      };
      const nextProofs = body.proofs ?? [];
      setProofs(nextProofs);
      setSubscribers(body.subscribers ?? []);
      if (body.summary) setSummary(body.summary);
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
      // If there are no pending proofs on first load, default to Subscribers view
      setActiveTab((prev) => {
        if (loading && nextProofs.every((p) => p.status !== "pending")) {
          return "subscribers";
        }
        return prev;
      });
      setError(null);
    } catch {
      setError("No se pudo cargar la consola SaaS.");
    } finally {
      setLoading(false);
    }
  }, [loading]);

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

  const handleReview = async (
    proof: FinancePaymentProofWithCustomer,
    decision: "approve" | "reject"
  ) => {
    setBusyId(proof.id);
    setError(null);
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
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error revisando comprobante.");
    } finally {
      setBusyId(null);
    }
  };

  const handleManageSubscriber = async (
    sub: SaasSubscriberAdminView,
    action: "grant_days" | "extend_trial" | "suspend" | "reactivate",
    opts?: { days?: number; recordIncome?: boolean }
  ) => {
    setBusyId(`sub:${sub.user_id}`);
    setError(null);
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
        onToast(`${sub.customer_name || sub.customer_email}: acceso de IA suspendido.`);
      } else {
        onToast(`${sub.customer_name || sub.customer_email}: acceso reactivado.`);
      }
      await loadDashboard();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error gestionando suscriptor.");
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBank(true);
    setError(null);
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error guardando datos.");
    } finally {
      setSavingBank(false);
    }
  };

  const pendingProofs = useMemo(
    () => proofs.filter((p) => p.status === "pending"),
    [proofs]
  );
  const resolvedProofs = useMemo(
    () => proofs.filter((p) => p.status !== "pending"),
    [proofs]
  );

  const filteredSubscribers = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return subscribers.filter((s) => {
      if (subFilter === "active" && s.effective_tier !== "paid") return false;
      if (subFilter === "expiring" && !s.expiring_soon) return false;
      if (
        subFilter === "trial" &&
        s.effective_tier !== "trial" &&
        s.effective_tier !== "provisional"
      ) {
        return false;
      }
      if (subFilter === "expired" && s.effective_tier !== "expired") return false;
      if (subFilter === "card" && !s.auto_renew) return false;
      if (!q) return true;
      return (
        s.customer_name.toLowerCase().includes(q) ||
        s.customer_email.toLowerCase().includes(q) ||
        (s.admin_notes ?? "").toLowerCase().includes(q)
      );
    });
  }, [subscribers, subFilter, subSearch]);

  if (loading) return null;

  return (
    <GlassCard className="border-line-strong space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-ink flex flex-wrap items-center gap-2">
            <ShieldCheck
              size={15}
              className="text-primary-bright shrink-0"
              aria-hidden="true"
            />
            <span>Consola de Suscriptores · Colibrí Finanzas</span>
            {pendingProofs.length > 0 && (
              <span className="rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-bold text-warning tabular-nums">
                {pendingProofs.length}{" "}
                {pendingProofs.length === 1 ? "boleta pendiente" : "boletas pendientes"}
              </span>
            )}
          </h3>
          <p className="text-xs text-subtle flex flex-wrap items-center gap-2">
            <span>Control real de pagos mensuales, fotos de boletas y acceso IA.</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                bankDetails?.cardCheckoutEnabled
                  ? "border-success-line bg-success-soft text-success"
                  : "border-line bg-surface-soft text-muted"
              }`}
            >
              <CreditCard size={10} aria-hidden="true" />
              {bankDetails?.cardCheckoutEnabled
                ? "Tarjeta Recurrente activa"
                : "Solo transferencia (Recurrente sin llaves)"}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setConfigOpen((v) => !v)}
          aria-expanded={configOpen}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-2.5 py-1 text-xs font-medium text-ink hover:border-line-strong transition cursor-pointer"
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

      {/* Real-time KPI Strip (computed from evaluateSubscriptionAccess, never stale status) */}
      {summary && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 tabular-nums">
          <KpiChip
            label="MRR activo"
            value={formatMoney(summary.activeMrrGtq, "GTQ")}
            tone="success"
          />
          <KpiChip
            label="Activos al día"
            value={String(summary.activePaidCount)}
            sub={
              summary.autoRenewCardCount > 0
                ? `${summary.autoRenewCardCount} auto-tarjeta`
                : "pagados"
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
                : "14 días"
            }
          />
          <KpiChip
            label="Vencidos"
            value={String(summary.expiredCount)}
            tone={summary.expiredCount > 0 ? "danger" : "neutral"}
          />
          <KpiChip
            label="Total clientes"
            value={String(summary.totalSubscribers)}
          />
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger-text"
        >
          {error}
        </div>
      )}

      {/* Owner bank transfer & pricing config */}
      {configOpen && (
        <form
          onSubmit={(e) => void handleSaveBank(e)}
          className="rounded-xl border border-line bg-surface-soft/55 p-3.5 space-y-3"
        >
          <p className="text-xs font-semibold text-ink">
            Cuenta bancaria para transferencias (0% comisión) y precios mensuales
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
              placeholder="Nombre completo del titular…"
            />
          </div>
          <div className="flex flex-wrap items-end gap-2.5">
            <div className="w-40">
              <TextInput
                label="Precio transferencia (Q)"
                type="number"
                value={founderPrice}
                onChange={setFounderPrice}
              />
            </div>
            <div className="w-44">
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
      )}

      {/* Target liquid account selector + Section switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <div className="inline-flex rounded-xl border border-line bg-surface-soft p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab("proofs")}
            className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === "proofs"
                ? "bg-surface-raised text-ink border border-line"
                : "text-muted hover:text-ink"
            }`}
          >
            <span>Boletas</span>
            <span className="rounded-full bg-surface-soft px-1.5 py-0.2 text-[10px] tabular-nums">
              {pendingProofs.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("subscribers")}
            className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === "subscribers"
                ? "bg-surface-raised text-ink border border-line"
                : "text-muted hover:text-ink"
            }`}
          >
            <Users size={12} aria-hidden="true" />
            <span>Clientes</span>
            <span className="rounded-full bg-surface-soft px-1.5 py-0.2 text-[10px] tabular-nums">
              {subscribers.length}
            </span>
          </button>
        </div>

        {liquidAccounts.length > 0 && (
          <label className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span>Acreditar cobros en:</span>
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

      {/* TAB A: PAYMENT PROOFS (WITH RECEIPT IMAGE PREVIEW + REJECTION REASON) */}
      {activeTab === "proofs" && (
        <div className="space-y-3">
          {pendingProofs.length === 0 ? (
            <p className="text-xs text-subtle">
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
                            <p className="text-[11px] text-subtle">{proof.ocr_summary}</p>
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
                              )})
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

          {/* Collapsible history of reviewed proofs */}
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
                  Historial reciente de boletas revisadas ({resolvedProofs.length})
                </span>
              </button>

              {showPastProofs && (
                <ul className="mt-2 space-y-1.5">
                  {resolvedProofs.slice(0, 15).map((p) => (
                    <li
                      key={p.id}
                      className="rounded-lg border border-line bg-surface-soft/40 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-ink">
                          {p.customer_name}
                        </span>{" "}
                        <span className="text-muted">
                          · {p.bank_name} #{p.reference_number} ·{" "}
                          {formatShortDateEs(p.created_at)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 tabular-nums">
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
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB B: FULL SUBSCRIBER DIRECTORY WITH SEARCH, FILTERS & 1-CLICK ACTIONS */}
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
                placeholder="Buscar por nombre, correo o nota…"
                className="input-field min-h-9 w-full !pl-8 !py-1.5 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "active", label: "Activos" },
                  { id: "expiring", label: "Por vencer" },
                  { id: "trial", label: "Prueba" },
                  { id: "expired", label: "Vencidos" },
                  { id: "card", label: "Tarjeta auto" },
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
            <p className="text-xs text-subtle py-2">
              No hay clientes que coincidan con este filtro.
            </p>
          ) : (
            <ul className="space-y-2">
              {filteredSubscribers.map((sub) => {
                const busy = busyId === `sub:${sub.user_id}`;
                const isSuspended = sub.plan_code === "suspended";
                const tierBadge =
                  isSuspended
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
                    className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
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
                            <span>
                              Vence: {formatShortDateEs(sub.access_until)}
                            </span>
                          )}
                          <span>
                            IA mes: {sub.monthly_usage.chatUsed}/{sub.monthly_chat_limit} chat ·{" "}
                            {sub.monthly_usage.ocrUsed}/{sub.monthly_ocr_limit} OCR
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
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleManageSubscriber(sub, "grant_days", {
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
                          disabled={busy}
                          onClick={() =>
                            void handleManageSubscriber(sub, "extend_trial", {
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
                            void handleManageSubscriber(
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
    </GlassCard>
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
    <div className="rounded-xl border border-line bg-surface-soft/50 px-3 py-2 space-y-0.5">
      <p className="text-[11px] text-subtle truncate">{label}</p>
      <p className={`text-sm font-bold truncate ${valueTone}`}>{value}</p>
      {sub && <p className="text-[10px] text-subtle truncate">{sub}</p>}
    </div>
  );
}
