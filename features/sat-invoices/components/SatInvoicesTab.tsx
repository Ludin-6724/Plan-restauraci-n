"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  FileText,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import {
  SatDeclarationPaymentModal,
  type SaveSatDeclarationPayload,
} from "@/features/finance/components/SatDeclarationPaymentModal";
import {
  formatMoney,
  type FinanceSatDeclaration,
} from "@/features/finance/types";
import { formatPeriodMonthLabelEs } from "@/features/finance/engine/sat-tax-summary";
import { todayInGuatemala } from "@/features/client-maintenance/utils/maintenance-rules";
import {
  SAT_INVOICE_SOURCE_KIND_LABELS,
  type PendingFelPaymentItem,
  type SatInvoiceAdminView,
  type SatInvoicesDashboard,
  type SatInvoiceSourceKind,
} from "../types";
import { buildWhatsAppInvoiceUrl } from "../utils/sat-invoice-rules";
import { UploadSatInvoiceModal } from "./UploadSatInvoiceModal";

interface SatInvoicesTabProps {
  onToast: (msg: string) => void;
  onPendingCountChange?: (count: number) => void;
  periodMonth?: string;
  onPeriodMonthChange?: (month: string) => void;
}

export function SatInvoicesTab({
  onToast,
  onPendingCountChange,
  periodMonth: controlledMonth,
  onPeriodMonthChange,
}: SatInvoicesTabProps) {
  const [localPeriodMonth, setLocalPeriodMonth] = useState(
    () => controlledMonth || todayInGuatemala().slice(0, 7)
  );
  const periodMonth = controlledMonth || localPeriodMonth;
  const setPeriodMonth = useCallback(
    (nextMonth: string) => {
      setLocalPeriodMonth(nextMonth);
      onPeriodMonthChange?.(nextMonth);
    },
    [onPeriodMonthChange]
  );
  const [dashboard, setDashboard] = useState<SatInvoicesDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [sourceFilter, setSourceFilter] = useState<
    "all" | SatInvoiceSourceKind
  >("all");
  const [search, setSearch] = useState("");

  const [uploadingFor, setUploadingFor] = useState<
    PendingFelPaymentItem | "manual" | null
  >(null);
  const [confirmDelete, setConfirmDelete] =
    useState<SatInvoiceAdminView | null>(null);
  const [declarations, setDeclarations] = useState<FinanceSatDeclaration[]>([]);
  const [declarationModalOpen, setDeclarationModalOpen] = useState(false);
  const [savingDeclaration, setSavingDeclaration] = useState(false);

  const loadDeclarations = useCallback(async () => {
    try {
      const res = await fetch("/api/finance/sat-declarations", {
        cache: "no-store",
      });
      const body = (await res.json().catch(() => null)) as {
        declarations?: FinanceSatDeclaration[];
      } | null;
      if (res.ok && Array.isArray(body?.declarations)) {
        setDeclarations(body.declarations);
      }
    } catch {
      /* non-fatal */
    }
  }, []);

  const loadDashboard = useCallback(
    async (month: string, isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/sat-invoices?month=${encodeURIComponent(month)}`,
          { cache: "no-store" }
        );
        const body = (await res.json().catch(() => null)) as
          | (SatInvoicesDashboard & { error?: string })
          | null;
        if (!res.ok || !body || !Array.isArray(body.invoices)) {
          throw new Error(
            body?.error || "No se pudieron cargar las facturas SAT."
          );
        }
        setDashboard(body);
        onPendingCountChange?.(body.summary.pendingFelCount);
        void loadDeclarations();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Error cargando facturas SAT."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onPendingCountChange, loadDeclarations]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/sat-invoices?month=${encodeURIComponent(periodMonth)}`,
          { cache: "no-store" }
        );
        const body = (await res.json().catch(() => null)) as
          | (SatInvoicesDashboard & { error?: string })
          | null;
        if (cancelled) return;
        if (!res.ok || !body || !Array.isArray(body.invoices)) {
          throw new Error(
            body?.error || "No se pudieron cargar las facturas SAT."
          );
        }
        setDashboard(body);
        onPendingCountChange?.(body.summary.pendingFelCount);
        void loadDeclarations();
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Error cargando facturas SAT."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [periodMonth, onPendingCountChange, loadDeclarations]);

  const activePeriodDeclaration = useMemo(
    () => declarations.find((d) => d.period_month === periodMonth) ?? null,
    [declarations, periodMonth]
  );

  const handleSaveDeclaration = async (payload: SaveSatDeclarationPayload) => {
    setSavingDeclaration(true);
    try {
      let res: Response;
      if (payload.receiptFile) {
        const fd = new FormData();
        fd.append("periodMonth", payload.periodMonth);
        fd.append("status", payload.status);
        if (payload.paidTaxGtq !== undefined && payload.paidTaxGtq !== null) {
          fd.append("paidTaxGtq", String(payload.paidTaxGtq));
        }
        if (payload.satFormReference) {
          fd.append("satFormReference", payload.satFormReference);
        }
        if (payload.notes) {
          fd.append("notes", payload.notes);
        }
        if (payload.txDate) {
          fd.append("txDate", payload.txDate);
        }
        if (payload.logExpenseFromAccountId) {
          fd.append("logExpenseFromAccountId", payload.logExpenseFromAccountId);
        }
        if (payload.removeReceipt) {
          fd.append("removeReceipt", "true");
        }
        fd.append("file", payload.receiptFile);
        res = await fetch("/api/finance/sat-declarations", {
          method: "POST",
          body: fd,
        });
      } else {
        res = await fetch("/api/finance/sat-declarations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo guardar la declaración SAT.");
      }
      onToast(
        payload.receiptFile
          ? `Declaración y comprobante de ${formatPeriodMonthLabelEs(payload.periodMonth)} guardados.`
          : `Declaración de ${formatPeriodMonthLabelEs(payload.periodMonth)} guardada.`
      );
      await loadDeclarations();
    } finally {
      setSavingDeclaration(false);
    }
  };

  const filteredInvoices = useMemo(() => {
    const list = dashboard?.invoices ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((inv) => {
      if (sourceFilter !== "all" && inv.source_kind !== sourceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        inv.client_name.toLowerCase().includes(q) ||
        inv.project_label.toLowerCase().includes(q) ||
        inv.dte_number.toLowerCase().includes(q) ||
        inv.client_nit.toLowerCase().includes(q)
      );
    });
  }, [dashboard, sourceFilter, search]);

  const handleSendWhatsApp = async (inv: SatInvoiceAdminView) => {
    if (!inv.download_url) {
      onToast("Esta factura no tiene archivo PDF ni enlace externo para compartir.");
      return;
    }
    const waUrl = buildWhatsAppInvoiceUrl({
      clientName: inv.client_name,
      clientPhone: inv.client_phone,
      projectLabel: inv.project_label,
      amount: inv.amount,
      currency: inv.currency,
      periodMonth: inv.period_month,
      dteNumber: inv.dte_number,
      downloadUrl: inv.download_url,
    });
    window.open(waUrl, "_blank", "noopener,noreferrer");

    try {
      await fetch(`/api/sat-invoices/${inv.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_whatsapp_sent" }),
      });
      void loadDashboard(periodMonth, true);
    } catch {
      /* non-fatal delivery timestamp */
    }
  };

  const handleSendEmail = async (inv: SatInvoiceAdminView) => {
    setBusyId(`email:${inv.id}`);
    try {
      const res = await fetch(`/api/sat-invoices/${inv.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_email" }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo enviar el correo.");
      }
      onToast(`Factura enviada por correo a ${inv.client_email}.`);
      void loadDashboard(periodMonth, true);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Error enviando correo.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (inv: SatInvoiceAdminView) => {
    setBusyId(`delete:${inv.id}`);
    setConfirmDelete(null);
    try {
      const res = await fetch(`/api/sat-invoices/${inv.id}`, {
        method: "DELETE",
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo eliminar la factura.");
      }
      onToast("Factura SAT eliminada.");
      void loadDashboard(periodMonth, true);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Error eliminando factura.");
    } finally {
      setBusyId(null);
    }
  };

  const summary = dashboard?.summary;
  const pendingPayments = dashboard?.pendingPayments ?? [];

  return (
    <div className="space-y-4">
      {/* Top toolbar */}
      <div className="rounded-xl border border-line bg-surface-soft/50 px-3.5 py-2.5 text-xs text-muted flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-start gap-2 min-w-0">
          <FileText
            size={14}
            className="text-primary-bright shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <span>
            Bóveda unificada de <strong className="text-ink">Facturas SAT (FEL)</strong>{" "}
            para Colibrí Finanzas, Granja La Bendición y servicios directos. Al
            subir un PDF se enlaza al cliente, a tu resumen SAT y a los
            recordatorios automáticos de declaración.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            type="month"
            aria-label="Mes fiscal SAT"
            value={periodMonth}
            onChange={(e) => {
              if (/^\d{4}-\d{2}$/.test(e.target.value)) {
                setPeriodMonth(e.target.value);
              }
            }}
            className="min-h-9 rounded-xl border border-line bg-surface-raised px-2.5 text-xs text-ink tabular-nums"
          />
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadDashboard(periodMonth, true)}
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
            onClick={() => setUploadingFor("manual")}
            className="btn-primary min-h-9 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} aria-hidden="true" />
            Subir factura manual
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-line bg-surface-soft/45 p-3">
            <span className="block text-[11px] text-subtle">
              Facturado ({formatPeriodMonthLabelEs(periodMonth)})
            </span>
            <p className="mt-1 text-lg font-semibold text-ink tabular-nums">
              {formatMoney(summary.totalInvoicedGtq, "GTQ")}
            </p>
            {summary.totalInvoicedUsd > 0 && (
              <span className="block text-[11px] text-muted tabular-nums">
                + {formatMoney(summary.totalInvoicedUsd, "USD")}
              </span>
            )}
          </div>

          <div className="rounded-xl border border-line bg-surface-soft/45 p-3">
            <span className="block text-[11px] text-subtle">
              Impuesto SAT est. ({summary.taxRatePct}%)
            </span>
            <p className="mt-1 text-lg font-semibold text-warning tabular-nums">
              {formatMoney(
                activePeriodDeclaration?.paid_tax_gtq ?? summary.estimatedTaxGtq,
                "GTQ"
              )}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <button
                type="button"
                onClick={() => setDeclarationModalOpen(true)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-bright hover:underline cursor-pointer"
              >
                <Upload size={11} aria-hidden="true" />
                <span>
                  {activePeriodDeclaration?.receipt_storage_path
                    ? "Actualizar pago"
                    : "Subir pago declaración"}
                </span>
              </button>
              {activePeriodDeclaration?.receipt_storage_path ? (
                <a
                  href={`/api/finance/sat-declarations/${activePeriodDeclaration.id}/receipt`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-success hover:underline"
                >
                  <span>Comprobante</span>
                  <ExternalLink size={10} aria-hidden="true" />
                </a>
              ) : (
                <Link
                  href="/finanzas?tab=resumen&sat=1"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-info hover:underline"
                >
                  Finanzas
                  <ArrowUpRight size={11} aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>

          <div
            className={`rounded-xl border p-3 ${
              summary.pendingFelCount > 0
                ? "border-warning-line bg-warning-soft/35"
                : "border-line bg-surface-soft/45"
            }`}
          >
            <span className="block text-[11px] text-subtle">
              Pagos sin FEL subida
            </span>
            <p
              className={`mt-1 text-lg font-semibold tabular-nums ${
                summary.pendingFelCount > 0 ? "text-warning" : "text-success"
              }`}
            >
              {summary.pendingFelCount}
            </p>
            <span className="block text-[11px] text-muted">
              {summary.pendingFelCount > 0
                ? "Sube el PDF para completar el mes"
                : "Todos los cobros facturados"}
            </span>
          </div>

          <div className="rounded-xl border border-line bg-surface-soft/45 p-3">
            <span className="block text-[11px] text-subtle">
              Entregadas a clientes
            </span>
            <p className="mt-1 text-lg font-semibold text-ink tabular-nums">
              {summary.deliveredCount} / {summary.invoiceCount}
            </p>
            <span className="block text-[11px] text-muted">
              {summary.satTaxEnabled
                ? "Recordatorio SAT automático activo"
                : "Activa SAT en Finanzas para alertas"}
            </span>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger-text flex items-center justify-between gap-2"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadDashboard(periodMonth, true)}
            className="underline cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Pending FEL Queue */}
      {!loading && pendingPayments.length > 0 && (
        <section className="rounded-xl border border-warning-line bg-warning-soft/20 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-warning flex items-center gap-1.5">
              <AlertTriangle size={14} aria-hidden="true" />
              Pagos cobrados sin factura FEL adjunta ({pendingPayments.length})
            </h3>
            <span className="text-[11px] text-muted">
              Sube el PDF de la SAT y se envía/vincula al cliente
            </span>
          </div>

          <ul className="space-y-2">
            {pendingPayments.map((item) => (
              <li
                key={item.key}
                className="rounded-xl border border-line bg-surface-raised p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-ink">{item.client_name}</strong>
                    <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-medium text-muted">
                      {SAT_INVOICE_SOURCE_KIND_LABELS[item.source_kind]}
                    </span>
                    <span className="text-[11px] text-subtle tabular-nums">
                      NIT: {item.client_nit}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted">
                    {item.project_label} · {item.issue_date} ·{" "}
                    <strong className="text-success tabular-nums">
                      {formatMoney(item.amount, item.currency)}
                    </strong>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setUploadingFor(item)}
                  className="btn-primary min-h-8 px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Upload size={12} aria-hidden="true" />
                  Subir FEL
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Filter & Search bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", "Todas"],
              ["colibri_card", "Colibrí Tarjeta"],
              ["colibri_transfer", "Colibrí Boleta"],
              ["maintenance_event", "SaaS / Mant."],
              ["manual", "Manuales"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSourceFilter(key)}
              className={`rounded-full border px-3 py-1 text-[11px] font-medium cursor-pointer ${
                sourceFilter === key
                  ? "border-line-strong bg-surface-raised text-ink"
                  : "border-line bg-surface-soft text-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por cliente, NIT o DTE…"
          className="min-h-8 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle w-full sm:w-56"
        />
      </div>

      {/* Invoices List */}
      {loading ? (
        <div className="space-y-2.5" aria-busy="true">
          <div className="h-20 rounded-xl border border-line bg-surface-soft/50 animate-pulse" />
          <div className="h-20 rounded-xl border border-line bg-surface-soft/50 animate-pulse" />
        </div>
      ) : filteredInvoices.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface-soft/30 px-4 py-8 text-center space-y-2">
          <p className="text-sm font-medium text-ink">
            No hay facturas SAT archivadas en{" "}
            {formatPeriodMonthLabelEs(periodMonth)}
          </p>
          <p className="text-xs text-muted max-w-md mx-auto">
            Sube el PDF desde la cola de pagos pendientes o registra una factura
            manual para llevar tu archivo fiscal al día.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {filteredInvoices.map((inv) => {
            const busyEmail = busyId === `email:${inv.id}`;
            const busyDel = busyId === `delete:${inv.id}`;
            return (
              <li
                key={inv.id}
                className="rounded-xl border border-line bg-surface-raised p-3.5 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm text-ink">
                        {inv.client_name}
                      </strong>
                      <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-medium text-muted">
                        {SAT_INVOICE_SOURCE_KIND_LABELS[inv.source_kind]}
                      </span>
                      <span className="text-[11px] text-subtle tabular-nums">
                        NIT {inv.client_nit}
                      </span>
                      {inv.dte_number && (
                        <span className="font-mono text-[10px] rounded-md border border-line bg-surface-soft px-1.5 py-0.5 text-muted">
                          DTE {inv.dte_number}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted">
                      {inv.project_label || "Servicio"} · Emitida{" "}
                      <span className="tabular-nums">{inv.issue_date}</span>
                      {inv.file_name ? ` · ${inv.file_name}` : ""}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[10px]">
                      {inv.delivered_via_whatsapp_at && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-success-line bg-success-soft px-2 py-0.5 font-medium text-success">
                          <CheckCircle2 size={10} aria-hidden="true" />
                          WhatsApp enviado
                        </span>
                      )}
                      {inv.delivered_via_email_at && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-info-line bg-info-soft px-2 py-0.5 font-medium text-info">
                          <CheckCircle2 size={10} aria-hidden="true" />
                          Correo enviado
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 tabular-nums">
                    <p className="text-base font-semibold text-ink">
                      {formatMoney(inv.amount, inv.currency)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1.5 border-t border-line">
                  {inv.download_url && (
                    <a
                      href={inv.download_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-success-line bg-success-soft px-2.5 text-xs font-semibold text-success"
                    >
                      <ExternalLink size={12} aria-hidden="true" />
                      Ver PDF
                    </a>
                  )}
                  {inv.download_url && (
                    <button
                      type="button"
                      onClick={() => void handleSendWhatsApp(inv)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-surface-soft px-2.5 text-xs font-semibold text-ink hover:bg-hover cursor-pointer"
                    >
                      <MessageCircle size={12} aria-hidden="true" />
                      WhatsApp
                    </button>
                  )}
                  {inv.client_email && inv.download_url && (
                    <button
                      type="button"
                      disabled={busyEmail}
                      onClick={() => void handleSendEmail(inv)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-soft px-2.5 text-xs font-medium text-muted hover:text-ink cursor-pointer disabled:opacity-50"
                    >
                      <Mail size={12} aria-hidden="true" />
                      {busyEmail ? "Enviando…" : "Enviar correo"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyDel}
                    onClick={() => setConfirmDelete(inv)}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-danger-line bg-danger-soft/60 px-2.5 text-xs font-medium text-danger-text cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    Eliminar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Upload Modal */}
      {uploadingFor && (
        <UploadSatInvoiceModal
          pendingItem={uploadingFor === "manual" ? null : uploadingFor}
          onClose={() => setUploadingFor(null)}
          onUploaded={(inv) => {
            setUploadingFor(null);
            onToast(
              `Factura SAT guardada para ${inv.client_name}. Ya está lista para enviar por WhatsApp o correo.`
            );
            void loadDashboard(periodMonth, true);
          }}
        />
      )}

      {declarationModalOpen && summary && (
        <SatDeclarationPaymentModal
          periodMonth={periodMonth}
          periodLabel={formatPeriodMonthLabelEs(periodMonth)}
          totalInvoicedGtq={summary.totalInvoicedGtq}
          taxRatePct={summary.taxRatePct}
          estimatedTaxGtq={summary.estimatedTaxGtq}
          existingDeclaration={activePeriodDeclaration}
          today={todayInGuatemala()}
          saving={savingDeclaration}
          onClose={() => setDeclarationModalOpen(false)}
          onSave={handleSaveDeclaration}
        />
      )}

      {/* Delete confirmation */}
      {confirmDelete && (
        <FinanceModalFrame
          title="¿Eliminar factura SAT archivada?"
          subtitle={`${confirmDelete.client_name} · ${formatMoney(confirmDelete.amount, confirmDelete.currency)}`}
          onClose={() => setConfirmDelete(null)}
          maxWidthClass="max-w-md"
          footer={
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="min-h-9 rounded-xl border border-line bg-surface-soft px-3.5 text-xs font-medium text-muted hover:text-ink cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(confirmDelete)}
                className="min-h-9 rounded-xl border border-danger-line bg-danger-soft px-3.5 text-xs font-semibold text-danger-text cursor-pointer"
              >
                Sí, eliminar factura
              </button>
            </div>
          }
        >
          <p className="text-xs text-muted leading-relaxed">
            Se eliminará el archivo PDF de almacenamiento privado y el enlace
            compartido dejará de funcionar. El ingreso contable en Finanzas no
            se borra.
          </p>
        </FinanceModalFrame>
      )}
    </div>
  );
}
